// [preview-bake] DIAG: penanda bundle terbaru sudah dimuat di browser
console.info('[preview-bake] module VoxelGeneratorView (versi diag) loaded');

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Castle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  History,
  ImageIcon,
  Layers,
  MessageSquare,
  Mountain,
  Music,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  RefreshCw,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Upload,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { FortressEditorView } from './FortressEditorView';
import { TerrainPaletteEditor } from './TerrainPaletteEditor';
import { TerrainBakePreview } from './TerrainBakePreview';
import { loadSavedRenderSettings, saveRenderSettings } from '../lib/renderSettings';
import { DEFAULT_ZBUFFER_EFFECTS } from '../engine/webgl25d';
import ThemeTextEditorModal from './ThemeTextEditorModal';
import { OfficerPortrait } from './HistoricalArt';
import { CAMPAIGN_PACKS } from '../data/campaigns';
import { resolveThemeFactionsAndActors } from '../lib/voxelPortrait';
import {
  bakeDefaultThemeAtlas,
  bakeSpritesheetNative,
  bakeSpritesheetNativePT,
  buildAssetById,
  buildSampleCharacter,
  chatVoxelLLM,
  collapseVoxelCharacter,
  coarsePreviewVoxelCm,
  fetchLlmModels,
  getCollapseKindForRegistryId,
  getOrVoxelizeV4Async,
  getOrVoxelizeV4ForCollapse,
  getSharedPTRenderer,
  inferKind,
  mergeSingleAssetAtlas,
  repairCharacter,
  validateCharacter,
} from '../engine/voxel';
import type { ThemeAtlasManifest, VoxelProgress } from '../engine/voxel';
import type {
  VoxelBakeSettings,
  VoxelCharacter,
  VoxelGameSlot,
  VoxelLibraryEntry,
  VoxelPTBakeSettings,
  LlmSettings,
} from '../types/voxel';
import { applyImageWeaponGrip, reconstruct2x4ImageToVoxelCharacter, type WeaponGripMode } from '../lib/imageToVoxel';
import { buildV4BoundsProxy, v4AssetScale } from '../standalone/voxelSources';
import { extractV4SourceFromPaste } from '../lib/v4Paste';
import type { FortressMapData, LanguageMode } from '../types/game';
import { DEFAULT_VOXEL_BAKE_SETTINGS, DEFAULT_VOXEL_PT_BAKE_SETTINGS, VOXEL_8_ANGLES, defaultClipFrameFor, estimateAtlasAreaPct, normalizeVoxelBakeSettings, normalizeVoxelPTBakeSettings, resolveClipFrameCount } from '../types/voxel';
import { VOXEL_ASSET_REGISTRY, VOXEL_REGISTRY_BY_ID, resolveRegistryId } from '../data/voxelAssetRegistry';
import {
  soundFX,
  type ThemeMusicPack,
  type ThemeMusicSlot,
  type ThemeSfxPack,
  type ThemeSfxSlot,
} from '../lib/audio';
import {
  DEFAULT_TERRAIN_PALETTE,
  UI_THEME_PRESETS,
  activateServerVoxelTheme,
  applyThemeUiTheme,
  fetchServerVoxelTheme,
  findUiThemePresetId,
  listServerVoxelThemes,
  normalizeThemeTerrainPalette,
  readLocalThemeBakeSettings,
  readLocalThemePTSettings,
  readLocalThemeTerrainPalette,
  readLocalThemeTextConfig,
  readLocalThemeUiTheme,
  resolveThemeTerrainPalette,
  terrainPaletteEquals,
  saveServerVoxelTheme,
  saveServerVoxelThemeAtlas,
  saveServerVoxelThemeBakeSettings,
  saveServerVoxelThemeTextConfig,
  saveServerVoxelThemeUiTheme,
  slugifyThemeId,
  writeLocalThemeBakeSettings,
  writeLocalThemePTSettings,
  writeLocalThemeTerrainPalette,
  writeLocalThemeUiTheme,
  type ThemeFactionActor,
  type ThemeTerrainPalette,
  type ThemeTerrainPaletteKey,
  type ThemeUiTheme,
  type VoxelThemeSummary,
  type VoxelThemeTextConfig,
} from '../lib/voxelThemes';
import { pruneBakeSheets } from '../lib/bakeSheetCache';

const SETTINGS_KEY = 'tk_voxel_llm_v1';
const LEGACY_LIBRARY_KEY = 'tk_voxel_library_v1';

/** Settings that change baked shading/post for every asset (cached sheets go stale). */
const LIGHTING_KEYS = [
  'sunIntensity', 'ambientIntensity', 'aoRays', 'shareSkyVis', 'maxSupersample',
  'sharpen', 'gamma', 'sunAzimuth', 'sunElevation',
] as const;

type LightingSnapshot = Pick<VoxelBakeSettings, (typeof LIGHTING_KEYS)[number]>;

const pickLighting = (bs: VoxelBakeSettings): LightingSnapshot =>
  Object.fromEntries(LIGHTING_KEYS.map((k) => [k, bs[k]])) as LightingSnapshot;

const lightingBaselineKey = (themeId: string) => `battle1_bake_lighting_v1_${themeId}`;

const readLightingBaseline = (themeId: string): LightingSnapshot | null => {
  try {
    const raw = localStorage.getItem(lightingBaselineKey(themeId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LightingSnapshot>;
    return LIGHTING_KEYS.every((k) => typeof parsed[k] === typeof DEFAULT_VOXEL_BAKE_SETTINGS[k])
      ? (parsed as LightingSnapshot)
      : null;
  } catch {
    return null;
  }
};

const writeLightingBaseline = (themeId: string, bs: VoxelBakeSettings): LightingSnapshot => {
  const snap = pickLighting(bs);
  try {
    localStorage.setItem(lightingBaselineKey(themeId), JSON.stringify(snap));
  } catch {
    /* quota / private mode — warning simply never clears */
  }
  return snap;
};

const lightingEqual = (a: LightingSnapshot, b: LightingSnapshot): boolean =>
  LIGHTING_KEYS.every((k) => a[k] === b[k]);

/** PT-only bake settings live in localStorage only (global key, not per-theme,
 *  never saved into the theme). Read on editor open, written on every change. */
const PT_SETTINGS_KEY = 'battle1_pt_bake_v1';

const readPTBakeSettings = (): VoxelPTBakeSettings => {
  try {
    const raw = localStorage.getItem(PT_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_VOXEL_PT_BAKE_SETTINGS };
    return normalizeVoxelPTBakeSettings(JSON.parse(raw) as Partial<VoxelPTBakeSettings>);
  } catch {
    return { ...DEFAULT_VOXEL_PT_BAKE_SETTINGS };
  }
};

const writePTBakeSettings = (pt: VoxelPTBakeSettings): void => {
  try {
    localStorage.setItem(PT_SETTINGS_KEY, JSON.stringify(pt));
  } catch {
    /* quota / private mode — PT settings simply don't persist */
  }
};


interface PromptChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  at: number;
  isPrompt?: boolean;
  isError?: boolean;
}

/** One previous preview state captured before a JSON paste / theme apply. */
interface PasteHistoryEntry {
  id: string;
  at: number;
  label: string;
  character: VoxelCharacter;
}

const countEntryVoxels = (character: VoxelCharacter): number => {
  let n = 0;
  for (const p of Object.values(character.parts ?? {})) {
    for (const layer of p.layers ?? []) {
      for (const ch of layer) if (ch !== '0') n++;
    }
  }
  return n;
};

const EXTERNAL_AGENT_PROMPT_ARCHITECT_SYSTEM = `Kamu adalah Arsitek Prompt untuk game strategi voxel Battle1.
Tugasmu BUKAN menulis JSON voxel, melainkan menyusun SATU prompt instruksi lengkap yang siap di-copy user dan diserahkan ke agen AI eksternal (seperti Claude/Codex/Gemini yang punya akses ke repo ini).

Aturan prompt yang kamu hasilkan:
1. Selalu wajibkan agen eksternal membaca dan mengikuti penuh dokumen kontrak \`VOXEL_ASSET_CONTRACT.md\`, termasuk aturan CLEAN-ROOM (dilarang membaca/menyontek file tema lain di \`data/voxel-themes/*.json\` atau menyalin preset di \`src/engine/voxel.ts\`; hanya boleh mengimpor \`VOXEL_ASSET_REGISTRY\`, \`themeKindToGeneratorKind\`, \`repairCharacter\`, \`validateCharacter\`).
2. Jabarkan secara konkret ide visual dari permintaan tema user (palet warna utama, gaya 10 unit pasukan + 2 artileri, 11 bangunan + 4 tembok sesuai orientasi X/Z di kontrak, 6 pohon organik bercabang/` + "`polyline`" + ` bukan bola polos, rumput, batu, 5 fauna, 2 fx).
3. Minta agen menyertakan:
   - Animasi FK (\`"rig": "fk"\` / \`"parent"\` / \`animPreset\`) + klip wajib \`rest\`, \`move\`, \`attack\`, \`death\`.
   - Konfigurasi \`textConfig\` lengkap (nama unit, \`count\` per rekrutmen, label markas/ekonomi/buff), \`factions\` (minimal 3 faksi & komandan/aktor unik sesuai era tema + \`voxelSlot\` atau \`voxelCharacter\` untuk potret voxel 3D di menu & HUD), \`terrainPalette\` (warna tanah, rumput, jalan, batu benteng, tebing, air sungai, kabut peta di Menu, Editor Peta & Battle), \`projectiles\` per unit ranged (\`speed\`, \`length\`, \`weight\`, \`areaRadius\`, \`color\` RGBA, \`blendMode\`, \`shape\`: \`"line"|"ball"|"box"\`, \`size\`), \`music\` (musik SNES MIDI 8-channel untuk \`menu\`, \`battle\`, \`victory\`, \`defeat\`), \`sfx\` (efek suara Web Audio per slot \`ranged\`, \`melee\`, \`heavyArtillery\`, \`directArtillery\`, \`horn\`, \`drum\`, \`collapse\`, \`click\`), dan opsional \`bakeSettings\` (\`sunIntensity\`, \`ambientIntensity\`, \`sunAzimuth\`, \`sunElevation\`, \`aoRays\`, \`maxSupersample\`, \`sharpen\`, \`gamma\`, serta \`ruin*\`) sesuai suasana tema.
   - Output disimpan sebagai file tema valid di \`data/voxel-themes/<slug_tema>.json\` (dan mengaktifkan \`activeThemeId\` di \`data/voxel-themes/_meta.json\`) setelah lolos \`repairCharacter\` + \`validateCharacter\`.
4. Format jawabanmu dalam satu blok Markdown rapi berbahasa Indonesia agar user bisa langsung klik Salin dan menempelkannya ke agen eksternal.`;

function buildExternalAgentPrompt(themeRequest: string): string {
  const clean = themeRequest.trim();
  const slug = slugifyThemeId(clean).replace(/-/g, '_') || 'custom_voxel_theme';
  return [
    `Tolong buatkan 1 tema aset voxel game Battle1 lengkap dari nol untuk tema: **"${clean}"**.`,
    ``,
    `### Aturan Wajib`,
    `1. Baca dan patuhi kontrak resmi \`VOXEL_ASSET_CONTRACT.md\` sepenuhnya.`,
    `2. **ATURAN CLEAN-ROOM**: DILARANG membaca/menyontek isi tema lain di \`data/voxel-themes/*.json\` ataupun menyalin fungsi preset bawaan (\`buildAssetById\`, \`buildSampleCharacter\`, \`buildCavalrySample\`, \`buildPropSample\`) di \`src/engine/voxel.ts\`. Hanya boleh import \`VOXEL_ASSET_REGISTRY\`, \`themeKindToGeneratorKind\` (\`src/data/voxelAssetRegistry.ts\`), serta \`repairCharacter\` & \`validateCharacter\` (\`src/engine/voxel.ts\`).`,
    `3. Rancang seluruh **${VOXEL_ASSET_REGISTRY.length} aset** memakai primitif \`ops\` (\`box\`, \`ellip\`, \`cyl\`, \`line\`, \`polyline\`, \`pt\`), palet khas tema **"${clean}"**, dan hirarki \`"rig": "fk"\` / \`"parent"\` / \`animPreset\` dengan klip wajib (\`rest\`, \`move\`, \`attack\`, \`death\`).`,
    `4. Pastikan:`,
    `   - Bangunan tidak kotak polos, menara lebih tinggi/lebar dari tembok, orientasi \`wall_h\`/\`gatehouse\`/\`palisade\`/\`bridge\` di sumbu **X** & \`wall_v\` di sumbu **Z**.`,
    `   - Pohon tampil sebagai rumpun 3–5 pohon organik bercabang (manfaatkan \`polyline\` untuk batang/kerucut meruncing, tanpa alas tanah solid), dan lahan sumber daya datar (\`y=0..2\`).`,
    `   - Sertakan \`textConfig\` lengkap (nama tema, label UI, nama unit, \`count\` unit per 1× rekrutmen yang sesuai tema), \`factions\` (3 faksi & aktor/pemimpin bertema lengkap dengan \`id\`, \`name\`, \`tag\`, \`actorName\`, \`actorTitle\`, \`color\`, \`voxelSlot\`/opsional \`voxelCharacter\`), \`terrainPalette\` (palet warna tanah, vegetasi dasar, jalan, batu benteng, tebing, sungai, kabut peta), \`projectiles\` untuk setiap unit ranged/artileri (\`speed\`, \`length\`, \`weight\`, \`areaRadius\`, \`color\` RGBA, \`blendMode\`, \`shape\`: \`"line"|"ball"|"box"\`, \`size\`), \`music\` (track \`menu\`, \`battle\`, \`victory\`, \`defeat\` SNES MIDI), \`sfx\` (resep efek suara per tema sesuai kontrak), dan opsional \`bakeSettings\` (\`sunIntensity\`, \`ambientIntensity\`, \`sunAzimuth\`, \`sunElevation\`, \`aoRays\`, \`maxSupersample\`, \`sharpen\`, \`gamma\`) sesuai suasana tema.`,
    `5. Validasi setiap entry dengan \`repairCharacter\` + \`validateCharacter\`, lalu simpan ke \`data/voxel-themes/${slug}.json\` (dan aktifkan \`activeThemeId\` di \`data/voxel-themes/_meta.json\` tanpa menghapus field meta lain).`,
  ].join('\n');
}

const LLM_PRESETS: { id: string; label: string; baseUrl: string; model: string }[] = [
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'gemini', label: 'Gemini (OpenAI-compat)', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash' },
  { id: 'ollama', label: 'Ollama (lokal)', baseUrl: 'http://localhost:11434/v1', model: 'llama3.1' },
  { id: 'lmstudio', label: 'LM Studio (lokal)', baseUrl: 'http://localhost:1234/v1', model: '' },
];

function loadSettings(): LlmSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { baseUrl: '', apiKey: '', model: '', temperature: 0.5, ...(JSON.parse(raw) as Partial<LlmSettings>) };
  } catch { /* ignore */ }
  return { baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini', temperature: 0.5 };
}

function readLegacyLocalLibrary(): VoxelLibraryEntry[] {
  try {
    const raw = localStorage.getItem(LEGACY_LIBRARY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as VoxelLibraryEntry[]) : [];
    }
  } catch { /* ignore */ }
  return [];
}

function downloadText(text: string, name: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function download(href: string, name: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
}
const uid = () => `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

/** Decode a server atlas PNG blob into a SIZE×SIZE canvas (exact pixels, no smoothing). */
const loadAtlasCanvasFromBlob = (blob: Blob, size: number) =>
  new Promise<HTMLCanvasElement>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const ctx = c.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('canvas 2d tidak tersedia'));
        return;
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(c);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('gagal memuat gambar atlas'));
    };
    img.src = url;
  });

/** Decode blob gambar (mis. shadow.webp) ke kanvas dengan dimensi aslinya. */
const loadImageCanvasFromBlob = (blob: Blob) =>
  new Promise<HTMLCanvasElement>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = Math.max(1, img.naturalWidth || img.width);
      c.height = Math.max(1, img.naturalHeight || img.height);
      const ctx = c.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('canvas 2d tidak tersedia'));
        return;
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      resolve(c);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('gagal memuat gambar shadow atlas'));
    };
    img.src = url;
  });

interface PreviewAtlasRect {
  x: number; y: number; w: number; h: number;
  anchorX: number; anchorY: number;
  ppv?: number;
}

/** Key atlas (sama persis dengan mapFramesToGameKeys) untuk 1 pose preview. */
function previewMainKeysFor(slot: VoxelGameSlot, dir8: number, anim: string, f: number, breached: boolean, cols = 1): string[] {
  const id = 'id' in slot ? slot.id : '';
  const out: string[] = [];
  // Frame 0 boleh jatuh ke key dasar; frame f > 0 JANGAN fallback ke frame 0
  // (dulu frame animasi yang hilang diam-diam jadi gambar diam).
  if (slot.kind === 'unit') {
    out.push(`${id}_attacker_${dir8}_${anim}_${f}`, `${id}_defender_${dir8}_${anim}_${f}`);
    if (f === 0) out.push(`${id}_attacker_${dir8}_rest_0`, `${id}_defender_${dir8}_rest_0`);
  } else if (slot.kind === 'siege') {
    if (breached) out.push(`${id}_${dir8}_breached`, `${id}_${dir8}_rest_0`);
    else {
      out.push(`${id}_${dir8}_${anim}_${f}`);
      if (f === 0) out.push(`${id}_${dir8}_rest_0`);
    }
  } else if (slot.kind === 'structure') {
    const a = VOXEL_8_ANGLES[dir8]?.gameAngle ?? 0;
    if (breached) out.push(`struct_${id}_${a}_breached`, `struct_${id}_${a}_0`);
    else if (f === 0) out.push(`struct_${id}_${a}_0`);
    else out.push(`struct_${id}_${a}_${f}`);
  } else if (slot.kind === 'tree') {
    const v = slot.variant;
    // Pohon di-resample ke 8 key game (pick8): N frame sumber ditahan merata di 8 key.
    // Preview wajib mengambil key yang memetakan ke frame sumber f, bukan key f —
    // untuk 2 frame, key 0 DAN key 1 sama-sama frame sumber 0 (= gambar diam).
    const kf = cols <= 1 ? 0 : Math.max(0, Math.min(7, Math.floor(((f + 0.5) * 8) / cols)));
    // Ryan 27 Des: varian 4..5 dibake dengan prefiks tree_hi<v> (anti-bentrok grid alias)
    if (breached) out.push(v >= 4 ? `tree_hi${v}_breached` : `tree_${v}_breached`);
    else if (v <= 3) {
      out.push(`tree_${v}_${kf}`);
      if (f === 0) out.push(`tree_${v}`, `tree_${v + 4}`, `tree_${v + 8}`, `tree_${v + 12}`);
    } else {
      out.push(`tree_hi${v}_${kf}`);
      if (f === 0) out.push(`tree_hi${v}`, `tree_${v}_${kf}`, `tree_${v}`);
    }
  } else if (slot.kind === 'scatter') {
    if (breached) out.push(`scatter_${id}_breached`);
    else if (id.startsWith('fauna_')) {
      out.push(`scatter_${id}_${dir8}_${f}`);
      if (f === 0) out.push(`scatter_${id}_${dir8}_0`, `scatter_${id}`);
    } else if (f === 0) out.push(`scatter_${id}`);
  }
  return out;
}

/** Key atlas gshadow_* (sama persis dengan mapShadowFramesToGameKeys) untuk pose preview. */
function previewShadowKeysFor(slot: VoxelGameSlot, dir8: number, breached: boolean): string[] {
  const id = 'id' in slot ? slot.id : '';
  const suf = breached ? '_breached' : '';
  if (slot.kind === 'unit' || slot.kind === 'siege') return [`gshadow_unit_${id}_${dir8}${suf}`];
  if (slot.kind === 'structure') {
    const a = VOXEL_8_ANGLES[dir8]?.gameAngle ?? 0;
    return [`gshadow_struct_${id}_${a}${suf}`];
  }
  if (slot.kind === 'tree') {
    // Ryan 27 Des: varian 4..5 pakai prefiks hi (sinkron atlas)
    return [slot.variant >= 4 ? `gshadow_tree_hi${slot.variant}${suf}` : `gshadow_tree_${slot.variant}${suf}`];
  }
  if (slot.kind === 'scatter') return [`gshadow_scatter_${id}${suf}`];
  return [];
}

/** Decode gshadow rgb_z_v1 (R=shadowAmt, A=coverage) seperti SHADOW_FS game → overlay gelap siap gambar.
 *  grayscaleR8=true: sumber = shadow atlas terpisah (R=shadowAmt, A=255). */
function decodeShadowRect(atlas: HTMLCanvasElement, r: PreviewAtlasRect, grayscaleR8 = false): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, r.w);
  c.height = Math.max(1, r.h);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(atlas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  // Game: lightMul = mix(1, shadowColor≈(0.15,0.18,0.24), pow(shadowAmt, 1.35)). Overlay hitam
  // dengan alpha ≈ pow(shadowAmt, 1.35) × (1 − rata-rata shadowColor) ≈ 0.81 × pow(shadowAmt, 1.35).
  for (let i = 0; i < d.length; i += 4) {
    if (!grayscaleR8) {
      const cov = d[i + 3] / 255;
      if (cov < 0.02) { d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0; continue; }
    }
    const amt = Math.pow(d[i] / 255, 1.35);
    d[i] = 0; d[i + 1] = 0; d[i + 2] = 0;
    d[i + 3] = Math.round(Math.max(0, Math.min(1, amt * 0.81)) * 255);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

interface AtlasPreviewData {
  key: string;
  regId: string;
  canvas: HTMLCanvasElement;
  frames: { sprite: PreviewAtlasRect; shadow?: PreviewAtlasRect; shadowCanvas?: HTMLCanvasElement }[];
  dur: number;
  cols: number;
  baseW: number;
  baseH: number;
  maxL: number;
  maxR: number;
  maxT: number;
  maxB: number;
  spriteW: number;
  spriteH: number;
  spritePpv: number;
  shadowPpv?: number;
}

let previewDummyCanvas: HTMLCanvasElement | null = null;
function getPreviewDummyCanvas(): HTMLCanvasElement {
  if (!previewDummyCanvas) {
    previewDummyCanvas = document.createElement('canvas');
    previewDummyCanvas.width = 1;
    previewDummyCanvas.height = 1;
  }
  return previewDummyCanvas;
}

interface Props {
  lang: LanguageMode;
  onBack: () => void;
  initialThemeId?: string;
  initialTab?: 'assets' | 'fortress';
  onThemeChanged?: (activeThemeId: string) => void;
  onTestBattle?: (map: FortressMapData) => void;
}

export function VoxelGeneratorView({ lang, onBack, initialThemeId, initialTab, onThemeChanged, onTestBattle }: Props) {
  const L = (id: string, en: string) => (lang === 'en' ? en : id);
  const [studioTab, setStudioTab] = useState<'assets' | 'fortress'>(initialTab ?? 'assets');

  useEffect(() => {
    if (initialTab) setStudioTab(initialTab);
  }, [initialTab]);

  // Panel chat kiri: bisa disembunyikan & di-resize (disimpan di localStorage).
  const [chatHidden, setChatHidden] = useState<boolean>(() => {
    try { return localStorage.getItem('tk_studio_chat_hidden') === '1'; } catch { return false; }
  });
  const [chatWidth, setChatWidth] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('tk_studio_chat_w'));
      return Number.isFinite(v) && v >= 220 ? Math.min(760, v) : 360;
    } catch { return 360; }
  });
  const [settingsCollapsed, setSettingsCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem('tk_studio_settings_collapsed') === '1'; } catch { return false; }
  });
  const studioGridRef = useRef<HTMLDivElement | null>(null);
  const chatResizingRef = useRef(false);
  useEffect(() => {
    try { localStorage.setItem('tk_studio_chat_hidden', chatHidden ? '1' : '0'); } catch {}
  }, [chatHidden]);
  useEffect(() => {
    try { localStorage.setItem('tk_studio_chat_w', String(Math.round(chatWidth))); } catch {}
  }, [chatWidth]);
  useEffect(() => {
    try { localStorage.setItem('tk_studio_settings_collapsed', settingsCollapsed ? '1' : '0'); } catch {}
  }, [settingsCollapsed]);

  const [settings, setSettings] = useState<LlmSettings>(loadSettings);
  const [showSettings, setShowSettings] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [presetId, setPresetId] = useState('openai');
  const [models, setModels] = useState<string[]>([]);
  const [testing, setTesting] = useState(false);

  const [current, setCurrent] = useState<VoxelCharacter>(() => buildSampleCharacter('spearman'));
  const [messages, setMessages] = useState<PromptChatMessage[]>([
    {
      id: uid(), role: 'system', at: Date.now(),
      text: 'Pembuat Prompt Agen Eksternal siap. Cukup tulis tema yang Anda inginkan (mis. "saya ingin aset tema xxyyzz"), lalu salin prompt yang dihasilkan dan serahkan ke agen eksternal sesuai VOXEL_ASSET_CONTRACT.md.',
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const [previewAnim, setPreviewAnim] = useState('rest');
  const [previewDamageState, setPreviewDamageState] = useState<'intact' | 'breached'>('intact');
  const [dir8, setDir8] = useState<number>(0);
  const [playing, setPlaying] = useState(true);
  const [shadow, setShadow] = useState(true);
  const [previewBg, setPreviewBg] = useState<'checker' | 'dark' | 'light' | 'terrain'>('light');
  /**
   * Ryan 19 Des: checkbox "Fake Voxel" setting render (voxelTerrain) —
   * menentukan terrain latar preview digambar terasering (ON) atau lereng
   * halus (OFF). Disimpan ke key setting render yang sama dipakai game.
   */
  const [fakeVoxel, setFakeVoxel] = useState<boolean>(() => loadSavedRenderSettings().voxelTerrain ?? true);
  const [ptBvhPopupOpen, setPtBvhPopupOpen] = useState<boolean>(false);
  /**
   * Ryan 20 Des: checkbox "Detail Noise Tanah" setting render (terrainDetail) —
   * sama dengan toggle di panel grafik game (label identik). Saat OFF, shader
   * mematikan seluruh blok noise tanah (uTerrainDetail=0) dan slider "Variasi
   * Tekstur Detail" tidak berefek; saat ON slider mengatur kontras noise.
   */
  const [detailNoise, setDetailNoise] = useState<boolean>(() => loadSavedRenderSettings().terrainDetail ?? true);
  /** Shader rumput: garis-garis bilah rumput berdiri di area hijau (bawah gelap, atas terang). */
  const [grassShader, setGrassShader] = useState<boolean>(() => loadSavedRenderSettings().grassShader ?? true);
  /** Simpan satu flag render ke key setting yang dipakai game (tk_render_settings_v2). */
  const persistRenderSetting = (patch: { voxelTerrain?: boolean; terrainDetail?: boolean; grassShader?: boolean }) => {
    const cur = loadSavedRenderSettings();
    saveRenderSettings({
      resScale: cur.resScale ?? 0.5,
      bilinearFilter: cur.bilinearFilter ?? true,
      terrainDetail: patch.terrainDetail ?? cur.terrainDetail ?? true,
      grassShader: patch.grassShader ?? cur.grassShader ?? true,
      brightness: cur.brightness ?? 50,
      acesToneMap: cur.acesToneMap ?? true,
      voxelTerrain: patch.voxelTerrain ?? cur.voxelTerrain ?? true,
      zEffects: { ...DEFAULT_ZBUFFER_EFFECTS, ...(cur.zEffects ?? {}) },
    });
  };
  const toggleFakeVoxel = () => {
    const next = !fakeVoxel;
    setFakeVoxel(next);
    persistRenderSetting({ voxelTerrain: next });
  };
  const toggleDetailNoise = () => {
    const next = !detailNoise;
    setDetailNoise(next);
    persistRenderSetting({ terrainDetail: next });
  };
  const toggleGrassShader = () => {
    const next = !grassShader;
    setGrassShader(next);
    persistRenderSetting({ grassShader: next });
  };
  /** Ryan 19 Des: ukuran kotak preview untuk latar "Terrain" (resize-aware). */
  const [previewBoxSize, setPreviewBoxSize] = useState<{ w: number; h: number }>({ w: 440, h: 300 });
  useEffect(() => {
    const el = previewBoxRef.current;
    if (!el) return;
    const measure = () => setPreviewBoxSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [previewZoomPct, setPreviewZoomPct] = useState<number>(400);
  const [displayTime, setDisplayTime] = useState(0);
  const previewBoxRef = useRef<HTMLDivElement | null>(null);
  const previewDragRef = useRef<{ active: boolean; x: number; y: number; sl: number; st: number }>({
    active: false, x: 0, y: 0, sl: 0, st: 0,
  });

  const [bakeSettings, setBakeSettings] = useState<VoxelBakeSettings>(() =>
    normalizeVoxelBakeSettings(readLocalThemeBakeSettings(initialThemeId ?? 'kerajaan_nobunaga')),
  );
  // PT-only settings: stored per-theme (localStorage + server JSON), with global fallback.
  const [ptSettings, setPTSettings] = useState<VoxelPTBakeSettings>(() =>
    normalizeVoxelPTBakeSettings(readLocalThemePTSettings(initialThemeId ?? 'kerajaan_nobunaga') ?? readPTBakeSettings()),
  );
  const [bakeSaveBusy, setBakeSaveBusy] = useState(false);
  const [lightingBaseline, setLightingBaseline] = useState<LightingSnapshot | null>(() =>
    readLightingBaseline(initialThemeId ?? 'kerajaan_nobunaga'),
  );

  const [settingTab, setSettingTab] = useState<'lighting' | 'ruin' | 'palette'>('lighting');
  const [showChatGuide, setShowChatGuide] = useState(true);
  const [themes, setThemes] = useState<VoxelThemeSummary[]>([{ id: 'kerajaan_nobunaga', name: 'Kerajaan Nobunaga', updatedAt: 0, entryCount: VOXEL_ASSET_REGISTRY.length }]);
  const [activeThemeId, setActiveThemeId] = useState<string>(initialThemeId ?? 'kerajaan_nobunaga');
  const [selectedThemeId, setSelectedThemeId] = useState<string>(initialThemeId ?? 'kerajaan_nobunaga');
  // Rect atlas tema saat ini (untuk perkiraan luas atlas live di slider ppv).
  const [atlasRects, setAtlasRects] = useState<Record<string, { w: number; h: number; ppv?: number }> | null>(null);
  const [atlasManifestPpv, setAtlasManifestPpv] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    setAtlasRects(null);
    setAtlasManifestPpv(null);
    void fetch(`/api/voxel-themes/${encodeURIComponent(selectedThemeId)}/atlas.json`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((man) => {
        if (!alive || !man?.rects) return;
        setAtlasRects(man.rects as Record<string, { w: number; h: number; ppv?: number }>);
        setAtlasManifestPpv(typeof man.ppv === 'number' ? man.ppv : null);
      })
      .catch(() => { /* atlas belum ada — perkiraan tidak tersedia */ });
    return () => { alive = false; };
  }, [selectedThemeId]);
  const atlasAreaPct = useMemo(
    () => estimateAtlasAreaPct(atlasRects, bakeSettings, atlasManifestPpv),
    [atlasRects, bakeSettings, atlasManifestPpv],
  );
  const [themeBusy, setThemeBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const [library, setLibrary] = useState<VoxelLibraryEntry[]>([]);
  const [slotChoice, setSlotChoice] = useState('char.melee');
  const slotChoiceRef = useRef(slotChoice);
  slotChoiceRef.current = slotChoice;

  const [atlasBakeStatus, setAtlasBakeStatus] = useState('');
  const [themeTextConfig, setThemeTextConfig] = useState<VoxelThemeTextConfig>({});
  const [themeMusic, setThemeMusic] = useState<ThemeMusicPack | undefined>(undefined);
  const [themeSfx, setThemeSfx] = useState<ThemeSfxPack | undefined>(undefined);
  const [themeFactions, setThemeFactions] = useState<ThemeFactionActor[] | undefined>(undefined);
  const [themeUiTheme, setThemeUiTheme] = useState<ThemeUiTheme | undefined>(undefined);
  const [themeTerrainPalette, setThemeTerrainPalette] = useState<Required<ThemeTerrainPalette>>(() => {
    const tid = initialThemeId ?? 'kerajaan_nobunaga';
    const base = normalizeThemeTerrainPalette(resolveThemeTerrainPalette({ id: tid, name: tid }));
    const local = readLocalThemeTerrainPalette(tid);
    return local ? normalizeThemeTerrainPalette({ ...base, ...local }) : base;
  });
  const [themeSaveSnapshot, setThemeSaveSnapshot] = useState<{
    bakeSettings: VoxelBakeSettings;
    ptSettings: VoxelPTBakeSettings;
    uiTheme?: ThemeUiTheme;
    terrainPalette: Required<ThemeTerrainPalette>;
  } | null>(null);
  const [savingUiTheme, setSavingUiTheme] = useState(false);
  const [playingMusicSlot, setPlayingMusicSlot] = useState<ThemeMusicSlot | null>(null);
  const [showTextEditor, setShowTextEditor] = useState(false);
  const [pasteHistory, setPasteHistory] = useState<PasteHistoryEntry[]>([]);
  const [showPasteHistory, setShowPasteHistory] = useState(false);
  const [applyingAsset, setApplyingAsset] = useState(false);
  const [leftTab, setLeftTab] = useState<'chat' | 'image'>('chat');
  const [imgHeight, setImgHeight] = useState(20);
  const [imgColors, setImgColors] = useState(20);
  const [imgPoseMode, setImgPoseMode] = useState<'auto' | 'tpose' | 'apose'>('auto');
  const [imgGrip, setImgGrip] = useState<WeaponGripMode>('forward');
  const [imgSpin90, setImgSpin90] = useState(false);
  const [imgWeaponType, setImgWeaponType] = useState<'auto' | 'sword' | 'spear' | 'axe'>('auto');
  const [imgKind, setImgKind] = useState<'character' | 'prop'>('character');
  const [imgUseOldAnims, setImgUseOldAnims] = useState(false);
  const [assetNameDraft, setAssetNameDraft] = useState('');
  const [assetSearchQuery, setAssetSearchQuery] = useState('');
  const [imgGripX, setImgGripX] = useState(0);
  const [imgGripY, setImgGripY] = useState(0);
  const [imgGripZ, setImgGripZ] = useState(0);
  const [imgDragging, setImgDragging] = useState(false);
  const [imgSourceUrl, setImgSourceUrl] = useState<string | null>(null);
  const [imgPending, setImgPending] = useState<VoxelCharacter | null>(null);
  const [imgPrePending, setImgPrePending] = useState<VoxelCharacter | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const imgDragDepth = useRef(0);
  const imgSourceRef = useRef<{ url: string; blob: Blob } | null>(null);
  const [pasteNotice, setPasteNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const pasteNoticeTimerRef = useRef<number | null>(null);
  const flashPasteNotice = useCallback((text: string, error = false) => {
    setPasteNotice({ text, error });
    if (pasteNoticeTimerRef.current) window.clearTimeout(pasteNoticeTimerRef.current);
    pasteNoticeTimerRef.current = window.setTimeout(() => setPasteNotice(null), 5000);
  }, []);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const assetCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const shadowCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const timeRef = useRef(0);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const currentKind = inferKind(current);
  const validation = useMemo(() => validateCharacter(current, inferKind(current)), [current]);
  const animNames = useMemo(() => Object.keys(current.animations ?? {}), [current]);
  const activeAnim = animNames.includes(previewAnim) ? previewAnim : (animNames[0] ?? 'rest');
  const activeClip = current.animations?.[activeAnim];
  const voxelCount = useMemo(() => {
    let n = 0;
    for (const p of Object.values(current.parts ?? {})) for (const layer of p.layers ?? []) for (const ch of layer) if (ch !== '0') n++;
    return n;
  }, [current]);

  // Persist settings (key stays browser-local only)
  useEffect(() => {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);

  useEffect(() => () => {
    if (pasteNoticeTimerRef.current) window.clearTimeout(pasteNoticeTimerRef.current);
  }, []);

  // Auto-scroll chat
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  const canonicalSelectedSlot = slotChoice !== 'none' ? (resolveRegistryId(slotChoice) ?? slotChoice) : undefined;
  const selectedSlotDef = canonicalSelectedSlot ? VOXEL_REGISTRY_BY_ID[canonicalSelectedSlot] : undefined;
  const supportsBreachedPreview = Boolean(
    selectedSlotDef &&
      (selectedSlotDef.gameSlot.kind === 'structure' ||
        // Ryan 23 Des: pohon/flora punya collapse kind 'tree' (tunggul + batang
        // tumbang + serasah) — ikut bisa di-preview Versi Hancur di generator.
        selectedSlotDef.gameSlot.kind === 'tree' ||
        selectedSlotDef.id === 'siege.heavy_artillery' ||
        selectedSlotDef.id === 'siege.direct_artillery'),
  );
  const showBreachedPreview = supportsBreachedPreview && previewDamageState === 'breached';
  const collapseKind = getCollapseKindForRegistryId(canonicalSelectedSlot);
  // Frame budget Preview Bake per klip: override tema (`bakeSettings.clipFrames`)
  // > `clip.frames` aset > default unit/artileri > default kategori — sama
  // persis dengan bake atlas.
  const previewClipFrames = useCallback(
    (
      source: VoxelCharacter,
      anim: string,
      isFauna: boolean,
      unitSlot: boolean,
      kind?: string,
    ): number => {
      const categoryFrames = isFauna
        ? 2
        : unitSlot
          ? bakeSettings.framesUnit
          : kind === 'tree'
            ? bakeSettings.framesFlora
            : bakeSettings.framesStructure;
      const defaultFrames = isFauna
        ? undefined
        : defaultClipFrameFor(kind, selectedSlotDef?.id, anim);
      return resolveClipFrameCount(
        source.animations?.[anim],
        categoryFrames,
        selectedSlotDef ? bakeSettings.clipFrames?.[`${selectedSlotDef.id}:${anim}`] : undefined,
        defaultFrames,
      );
    },
    [bakeSettings.framesUnit, bakeSettings.framesFlora, bakeSettings.framesStructure, bakeSettings.clipFrames, selectedSlotDef],
  );
  const assetClipFrames = (anim: string): number => {
    const isFauna = !!selectedSlotDef?.id.startsWith('fauna.');
    const unitSlot = !selectedSlotDef || selectedSlotDef.kind === 'character' || selectedSlotDef.kind === 'siege';
    return previewClipFrames(current, anim, isFauna, unitSlot, selectedSlotDef?.kind);
  };
  // Fase 1/1b/2: hasil voxelisasi async + progress. Selama loading, preview
  // menampilkan `current` (proxy/mesh) supaya tidak kosong. Cache di
  // getOrVoxelizeV4Async membuat ganti nama/edit kecil tidak mengulang kerja.
  const [asyncVoxelChar, setAsyncVoxelChar] = useState<VoxelCharacter | null>(null);
  const [voxelProgress, setVoxelProgress] = useState<VoxelProgress | null>(null);
  const voxelRunRef = useRef(0);
  useEffect(() => {
    const v4Src = (current as VoxelCharacter & { __v4?: Record<string, unknown> }).__v4;
    if (!v4Src) {
      setAsyncVoxelChar(null);
      setVoxelProgress(null);
      return;
    }
    const v4Mode = ptSettings.v4RenderMode ?? (ptSettings.v4UsePT ? 'v4_pt' : 'v4_fast');
    // PENJAGA mode v4 PT (Fase 1b): di mode v4 PT / v4_fast / greedy mesh TIDAK PERNAH voxelize
    // kecuali untuk keruntuhan (preview Hancur). Greedy Meshing selalu ON.
    const needVoxel = showBreachedPreview;
    if (!needVoxel) {
      setAsyncVoxelChar(null);
      setVoxelProgress(null);
      return;
    }
    const runId = ++voxelRunRef.current;
    let cancelled = false;
    setVoxelProgress({ partIndex: 0, partCount: 0, voxelsDone: 0 });
    (async () => {
      try {
        const onProgress = (p: VoxelProgress) => {
          if (!cancelled) setVoxelProgress(p);
        };
        // Hancur: voxelisasi ruin-res (ruinVoxelPpv) + upsample 10cm — bentuk
        // runtuhnya SAMA dengan game (paritas 23 Des tetap terjaga via upsample).
        // v4_voxel: preview kasar ala v4.html (clamp maxSpan/68) — secepat v4.html.
        const vox = showBreachedPreview
          ? await getOrVoxelizeV4ForCollapse(v4Src, bakeSettings, { onProgress })
          : await getOrVoxelizeV4Async(v4Src, {
              floraCropVox: bakeSettings.floraCropVox,
              voxelCm: coarsePreviewVoxelCm(current),
              surfaceOnly: true,
              onProgress,
            });
        if (cancelled || voxelRunRef.current !== runId) return;
        setAsyncVoxelChar(vox);
        setVoxelProgress(null);
      } catch {
        if (!cancelled) setVoxelProgress(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [current, showBreachedPreview, ptSettings.v4RenderMode, ptSettings.v4UsePT, bakeSettings.floraCropVox, bakeSettings.ruinVoxelPpv]);

  const previewCharacter = useMemo(() => {
    const v4Src = (current as VoxelCharacter & { __v4?: Record<string, unknown> }).__v4;
    if (v4Src) {
      if (showBreachedPreview) {
        // Hasil voxelisasi Hancur dari effect async (ruin res + upsample 10cm);
        // selama loading, tampilkan current supaya preview tidak kosong.
        if (asyncVoxelChar) return collapseVoxelCharacter(asyncVoxelChar, { kind: collapseKind, bakeSettings });
      }
      return current;
    }
    return showBreachedPreview
      ? collapseVoxelCharacter(current, { kind: collapseKind, bakeSettings })
      : current;
  }, [showBreachedPreview, current, collapseKind, bakeSettings, asyncVoxelChar]);
  const previewVoxelCount = useMemo(() => {
    let n = 0;
    for (const p of Object.values(previewCharacter.parts ?? {})) for (const layer of p.layers ?? []) for (const ch of layer) if (ch !== '0') n++;
    return n;
  }, [previewCharacter]);
  const previewHeight = useMemo(() => {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of Object.values(previewCharacter.parts ?? {})) {
      minY = Math.min(minY, p.offset[1]);
      maxY = Math.max(maxY, p.offset[1] + p.size[1]);
    }
    return Number.isFinite(minY) && Number.isFinite(maxY) ? Math.max(0, maxY - minY) : validation.height;
  }, [previewCharacter, validation.height]);
  /** Asset-level V4 physical scale (`voxelScale` in the V4 JSON, default 1). */
  const currentV4Scale = (current as VoxelCharacter & { __v4?: { voxelScale?: number } }).__v4?.voxelScale ?? 1;

  // Cached per base VoxelCharacter reference so toggling Utuh <-> Versi Hancur or directions is instant.
  const previewBakeCacheRef = useRef(
    new WeakMap<
      VoxelCharacter,
      Map<
        string,
        {
          canvas: HTMLCanvasElement;
          frames: ReturnType<typeof bakeSpritesheetNative>['manifest']['frames'];
          cw: number;
          ch: number;
          dur: number;
          cols: number;
        }
      >
    >(),
  );

  const ptPreviewCacheRef = useRef(
    new WeakMap<VoxelCharacter, Map<string, { canvas: HTMLCanvasElement; frames: ReturnType<typeof bakeSpritesheetNative>['manifest']['frames']; cw: number; ch: number; dur: number; cols: number }>>(),
  );
  const [ptPreview, setPtPreview] = useState<{
    key: string;
    /** Character the frame was baked from — stale frames are reused only for the same character. */
    src: VoxelCharacter;
    data: { canvas: HTMLCanvasElement; frames: ReturnType<typeof bakeSpritesheetNative>['manifest']['frames']; cw: number; ch: number; dur: number; cols: number };
  } | null>(null);

  // Preview WYSIWYG: bake 1 aset lewat pipeline atlas yang sama dengan Full Bake /
  // Single Bake (bakeDefaultThemeAtlas onlyRegistryIds) lalu komposisi sprite +
  // gshadow_* dari rect atlas memakai aturan render game (anchor + ppv masing-masing).
  const useAtlasPreview = !!selectedSlotDef && !(canonicalSelectedSlot ?? '').startsWith('fx.');
  const [atlasPreview, setAtlasPreview] = useState<AtlasPreviewData | null>(null);
  const [atlasPreviewError, setAtlasPreviewError] = useState('');
  const [atlasPreviewWarning, setAtlasPreviewWarning] = useState('');
  const [atlasPreviewBusy, setAtlasPreviewBusy] = useState<{ stage: string; startedAt: number; elapsedMs: number } | null>(null);
  const atlasPreviewMeta = useMemo(() => {
    if (!useAtlasPreview || !canonicalSelectedSlot || !selectedSlotDef) return null;
    const targetAnim = showBreachedPreview ? 'rest' : activeAnim;
    const clip = current.animations?.[targetAnim];
    const clipDur = showBreachedPreview ? 0 : (clip?.duration ?? 0);
    const isFauna = !!selectedSlotDef.id.startsWith('fauna.');
    // Pohon di game: 8 key game berputar pada 4.2 key/detik (siegeEngine treeBaseTick),
    // satu siklus ±1.9 dtk — bukan durasi klip rest V4 (yang bisa 8+ dtk).
    const dur = isFauna && clipDur > 0.01
      ? clipDur / 2
      : selectedSlotDef.kind === 'tree' && !showBreachedPreview
        ? 8 / 4.2
        : clipDur;
    const unitSlot = selectedSlotDef.kind === 'character' || selectedSlotDef.kind === 'siege';
    const cols = showBreachedPreview
      ? 1
      : clipDur > 0.01
        ? previewClipFrames(current, targetAnim, isFauna, unitSlot, selectedSlotDef.kind)
        : 1;
    const useShadow = showBreachedPreview ? true : shadow;
    const key = `${canonicalSelectedSlot}|${dir8}|${targetAnim}|${useShadow ? 1 : 0}|${cols}|${JSON.stringify(bakeSettings)}|${JSON.stringify(ptSettings)}|${JSON.stringify(themeTerrainPalette)}|${selectedThemeId}`;
    return { regId: canonicalSelectedSlot, targetAnim, dur, cols, useShadow, key };
  }, [useAtlasPreview, canonicalSelectedSlot, selectedSlotDef, showBreachedPreview, activeAnim, current, dir8, shadow, bakeSettings, ptSettings, themeTerrainPalette, selectedThemeId, previewClipFrames]);

  useEffect(() => {
    const meta = atlasPreviewMeta;
    if (!meta || !canonicalSelectedSlot || !selectedSlotDef) return;
    let cancelled = false;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          setAtlasPreviewError('');
          setAtlasPreviewWarning('');
          const startedAt = performance.now();
          setAtlasPreviewBusy({ stage: canonicalSelectedSlot, startedAt, elapsedMs: 0 });
          console.info(`[preview-bake] mulai bake 1 aset: ${canonicalSelectedSlot} anim=${meta.targetAnim} cols=${meta.cols} dir8=${dir8}`);
          const single = await bakeDefaultThemeAtlas(
            1.0,
            [{ registryId: canonicalSelectedSlot, character: current, name: current.name }],
            (done, total, id) => {
              if (cancelled) return;
              setAtlasPreviewBusy((prev) => ({ stage: `${done}/${total} · ${id}`, startedAt: prev?.startedAt ?? startedAt, elapsedMs: performance.now() - (prev?.startedAt ?? startedAt) }));
            },
            bakeSettings,
            undefined,
            {
              fullBake: true,
              // Scope terpisah: sheet parsial preview tidak boleh menimpa cache tema.
              cacheScope: `preview:${selectedThemeId}`,
              ptSettings,
              terrainPalette: themeTerrainPalette,
              onlyRegistryIds: [canonicalSelectedSlot],
              previewOnly: { dir8, anim: meta.targetAnim, cols: meta.cols, breached: showBreachedPreview },
              signal: ctrl.signal,
            },
          );
          if (cancelled) return;
          const rects = single.manifest.rects as Record<string, PreviewAtlasRect>;
          // [preview-bake] DIAG: isi rect hasil bake + key yang dicari
          const rectKeys = Object.keys(rects);
          console.info(`[preview-bake] bake done ${canonicalSelectedSlot}: rects=${rectKeys.length}`, rectKeys.filter((k) => k.includes('tree')).slice(0, 30));
          const slot = selectedSlotDef.gameSlot;
          const shKey = meta.useShadow
            ? previewShadowKeysFor(slot, dir8, showBreachedPreview).find((k) => rects[k])
            : undefined;
          const shadowRect = shKey ? rects[shKey] : undefined;
          const shadowSource = single.shadowCanvas ?? single.canvas;
          const shadowCanvas = shadowRect
            ? decodeShadowRect(shadowSource, shadowRect, Boolean(single.shadowCanvas))
            : undefined;
          const frames: AtlasPreviewData['frames'] = [];
          for (let f = 0; f < Math.max(1, meta.cols); f++) {
            const wanted = previewMainKeysFor(slot, dir8, meta.targetAnim, f, showBreachedPreview, meta.cols);
            const k = wanted.find((kk) => rects[kk]);
            if (!k) {
              // Jangan diam-diam pakai frame 0: frame f hilang = animasi diam.
              console.warn(`[preview-bake] frame ${f}/${meta.cols} tidak ada di rects: cari`, wanted, `cols=${meta.cols} anim=${meta.targetAnim} dir8=${dir8}`);
              break;
            }
            if (f === 0) console.info(`[preview-bake] frame 0 ketemu: key=${k}`);
            frames.push({ sprite: rects[k], shadow: shadowRect, shadowCanvas });
          }
          if (!frames.length) {
            setAtlasPreviewBusy(null);
            setAtlasPreviewError(`Frame preview tidak ditemukan (${canonicalSelectedSlot}).`);
            return;
          }
          if (frames.length < Math.max(1, meta.cols)) {
            setAtlasPreviewWarning(`Hanya ${frames.length}/${meta.cols} frame preview yang ketemu (${canonicalSelectedSlot}) — animasi bisa diam.`);
          }
          let maxL = 0, maxR = 0, maxT = 0, maxB = 0;
          const grow = (r: PreviewAtlasRect | undefined) => {
            if (!r) return;
            const p = r.ppv || 1;
            const w = r.w / p, h = r.h / p;
            maxL = Math.max(maxL, r.anchorX * w);
            maxR = Math.max(maxR, (1 - r.anchorX) * w);
            maxT = Math.max(maxT, r.anchorY * h);
            maxB = Math.max(maxB, (1 - r.anchorY) * h);
          };
          for (const fr of frames) { grow(fr.sprite); grow(fr.shadow); }
          const sp = frames[0].sprite;
          const spritePpv = sp.ppv || 1;
          setAtlasPreviewBusy(null);
          setAtlasPreview({
            key: meta.key,
            regId: meta.regId,
            canvas: single.canvas,
            frames,
            dur: meta.dur,
            cols: frames.length,
            baseW: Math.max(1, Math.ceil(maxL + maxR)),
            baseH: Math.max(1, Math.ceil(maxT + maxB)),
            maxL, maxR, maxT, maxB,
            spriteW: Math.round(sp.w / spritePpv),
            spriteH: Math.round(sp.h / spritePpv),
            spritePpv,
            shadowPpv: shadowRect ? (shadowRect.ppv || 1) : undefined,
          });
        } catch (err) {
          if ((err as DOMException)?.name === 'AbortError') { console.info('[preview-bake] dibatalkan (abort)'); return; }
          const msg = err instanceof Error ? err.message : String(err);
          setAtlasPreviewBusy(null);
          setAtlasPreviewError(msg);
          console.warn('[preview-bake] bake 1 aset gagal:', err);
        }
      })();
    }, 80);
    return () => {
      cancelled = true;
      ctrl.abort();
      window.clearTimeout(timer);
    };
  }, [atlasPreviewMeta, current, canonicalSelectedSlot, selectedSlotDef, selectedThemeId, bakeSettings, ptSettings, themeTerrainPalette, dir8, showBreachedPreview]);

  // Ticker selama bake preview berjalan supaya user lihat waktu berjalan (tidak terkesan freeze).
  useEffect(() => {
    if (!atlasPreviewBusy) return;
    const iv = window.setInterval(() => {
      setAtlasPreviewBusy((prev) => (prev ? { ...prev, elapsedMs: performance.now() - prev.startedAt } : prev));
    }, 250);
    return () => window.clearInterval(iv);
  }, [atlasPreviewBusy?.startedAt]);

  // Bake exact game-resolution sprite frames (pxPerVoxel = 1.0 + global bakeSettings)
  // Memoized separately from zoom so slider/wheel zoom runs at zero CPU cost.
  const bakedPreview = useMemo(() => {
    // WebGL2 PT owns the preview for this character: skip the synchronous CPU
    // bake entirely (wasted work + canvas-quality flash) and reuse the last PT
    // frame's dims until the new PT frame arrives.
    if (useAtlasPreview) {
      return {
        canvas: getPreviewDummyCanvas(),
        frames: [],
        cw: atlasPreview ? atlasPreview.spriteW : 1,
        ch: atlasPreview ? atlasPreview.spriteH : 1,
        dur: 0,
        cols: 0,
      };
    }
    if (ptSettings.renderer === 'webgl2' && ptPreview?.src === previewCharacter) {
      return ptPreview.data;
    }
    // Image tab preview: bake the pending conversion without touching `current`.
    const targetAnim = showBreachedPreview ? 'rest' : activeAnim;
    const previewSource = previewCharacter; // pending image result only enters preview on Use This
    const clip = previewSource.animations?.[targetAnim];
    const clipDur = showBreachedPreview ? 0 : (clip?.duration ?? 0);
    // Fauna: selalu 2 frame (pose langkah kiri/kanan dari siklus 4 fase) —
    // durasi preview dibagi 2 supaya ayunan langkahnya tidak terlihat pelan.
    const isFauna = !!selectedSlotDef?.id.startsWith('fauna.');
    const dur = isFauna && clipDur > 0.01 ? clipDur / 2 : clipDur;
    // Preview frame budget follows per-clip setting (override tema >
    // clip.frames aset > default kategori) — sama dengan bake atlas.
    const unitSlot =
      !selectedSlotDef ||
      selectedSlotDef.kind === 'character' ||
      selectedSlotDef.kind === 'siege';
    const cols = showBreachedPreview
      ? 1
      : clipDur > 0.01
        ? previewClipFrames(previewSource, targetAnim, isFauna, unitSlot, selectedSlotDef?.kind)
        : 1;
    const useShadow = showBreachedPreview ? true : shadow;

    const modeTag = showBreachedPreview
      ? `b:${collapseKind}:${bakeSettings.ruinHeightRatio},${bakeSettings.wallRuinHeightRatio},${bakeSettings.ruinSpread},${bakeSettings.ruinScorch},${bakeSettings.ruinVoxelPpv}`
      : 'i';
    // ptMeshQuality (Compile Mesh Asli/Ringan/Lowest) masuk cache key supaya
    // ganti kualitas compile benar-benar me-rebake preview CPU.
    const cacheKey = `${modeTag}|${targetAnim}|${dir8}|${useShadow ? 1 : 0}|${cols}|${ptSettings.ptMeshQuality}|${ptSettings.giStrength}|${ptSettings.shadowDarkness}|${bakeSettings.sunIntensity},${bakeSettings.ambientIntensity},${bakeSettings.aoRays},${bakeSettings.shareSkyVis ? 1 : 0},${bakeSettings.maxSupersample},${bakeSettings.sharpen ? 1 : 0},${bakeSettings.gamma},${bakeSettings.sunAzimuth},${bakeSettings.sunElevation}`;
    let charMap = previewBakeCacheRef.current.get(previewSource);
    const hit = charMap?.get(cacheKey);
    if (hit) return hit;

    const bakedNative = bakeSpritesheetNative(previewCharacter, {
      angles: [dir8],
      anims: [targetAnim],
      framesPerClip: cols,
      // Explicit override: clip.frames aset tidak boleh mengalahkan angka kolom preview.
      clipFrames: { [targetAnim]: cols },
      pxPerVoxel: 1.0,
      groundShadow: useShadow,
      bakeSettings,
      ptSettings,
    });
    const cw = Math.max(1, bakedNative.manifest.cellWidth ?? bakedNative.manifest.spriteSize);
    const ch = Math.max(1, bakedNative.manifest.cellHeight ?? bakedNative.manifest.spriteSize);
    const res = {
      canvas: bakedNative.canvas,
      frames: bakedNative.manifest.frames,
      cw,
      ch,
      dur,
      cols: Math.max(1, bakedNative.manifest.frames.length),
    };
    if (!charMap) {
      charMap = new Map();
      previewBakeCacheRef.current.set(previewSource, charMap);
    }
    if (charMap.size >= 24) {
      const oldest = charMap.keys().next().value;
      if (oldest !== undefined) charMap.delete(oldest);
    }
    charMap.set(cacheKey, res);
    return res;
    // ptSettings (bukan hanya .renderer): ganti Compile Mesh (ptMeshQuality) harus
    // me-rebake preview CPU juga — dulu hanya renderer yang memicu recompute.
  }, [current, previewCharacter, showBreachedPreview, collapseKind, activeAnim, dir8, shadow, bakeSettings, ptSettings, ptPreview, selectedSlotDef, previewClipFrames, useAtlasPreview, atlasPreview]);

  const ptPreviewMeta = useMemo(() => {
    const targetAnim = showBreachedPreview ? 'rest' : activeAnim;
    const clip = previewCharacter.animations?.[targetAnim];
    const clipDur = showBreachedPreview ? 0 : (clip?.duration ?? 0);
    const isFauna = !!selectedSlotDef?.id.startsWith('fauna.');
    const dur = isFauna && clipDur > 0.01 ? clipDur / 2 : clipDur;
    // Same per-clip budget as bakedPreview above.
    const unitSlot =
      !selectedSlotDef ||
      selectedSlotDef.kind === 'character' ||
      selectedSlotDef.kind === 'siege';
    const cols = showBreachedPreview
      ? 1
      : clipDur > 0.01
        ? previewClipFrames(previewCharacter, targetAnim, isFauna, unitSlot, selectedSlotDef?.kind)
        : 1;
    const useShadow = showBreachedPreview ? true : shadow;
    const v4Scale = (previewCharacter as { __v4?: { voxelScale?: number } }).__v4?.voxelScale ?? 1;
    const key = `${previewCharacter.name}|${v4Scale}|${showBreachedPreview ? 1 : 0}|${collapseKind}|${targetAnim}|${dir8}|${useShadow ? 1 : 0}|${cols}|${JSON.stringify(bakeSettings)}|${JSON.stringify(ptSettings)}|${JSON.stringify(themeTerrainPalette)}`;
    return { targetAnim, dur, cols, useShadow, key };
  }, [previewCharacter, showBreachedPreview, collapseKind, activeAnim, dir8, shadow, bakeSettings, ptSettings, themeTerrainPalette, selectedSlotDef, previewClipFrames]);

  useEffect(() => {
    if (useAtlasPreview) return;
    if (ptSettings.renderer !== 'webgl2') return;
    const ptRenderer = getSharedPTRenderer();
    if (!ptRenderer) return;
    const { targetAnim, dur, cols, useShadow, key } = ptPreviewMeta;
    // Cache per character OBJECT (not name) so re-pasting the same asset with a
    // different voxelScale can never reuse the previous frame.
    let charMap = ptPreviewCacheRef.current.get(previewCharacter);
    const cached = charMap?.get(key);
    if (cached) {
      setPtPreview({ key, src: previewCharacter, data: cached });
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const bakedPT = await bakeSpritesheetNativePT(
            previewCharacter,
            {
              angles: [dir8],
              anims: [targetAnim],
              framesPerClip: cols,
              clipFrames: { [targetAnim]: cols },
              pxPerVoxel: 1.0,
              groundShadow: useShadow,
              bakeSettings,
              ptSettings,
              terrainPalette: themeTerrainPalette,
            },
            ptRenderer,
          );
          if (cancelled) return;
          const cw = Math.max(1, bakedPT.manifest.cellWidth ?? bakedPT.manifest.spriteSize);
          const ch = Math.max(1, bakedPT.manifest.cellHeight ?? bakedPT.manifest.spriteSize);
          const data = {
            canvas: bakedPT.canvas,
            frames: bakedPT.manifest.frames,
            cw,
            ch,
            dur,
            cols: Math.max(1, bakedPT.manifest.frames.length),
          };
          if (!charMap) {
            charMap = new Map();
            ptPreviewCacheRef.current.set(previewCharacter, charMap);
          }
          if (charMap.size >= 16) {
            const oldest = charMap.keys().next().value;
            if (oldest !== undefined) charMap.delete(oldest);
          }
          charMap.set(key, data);
          setPtPreview({ key, src: previewCharacter, data });
        } catch {
          // WebGL2 PT failed — drop the stale frame so the CPU fallback takes
          // over (unless a newer bake is already in flight).
          if (!cancelled) setPtPreview(null);
        }
      })();
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [ptSettings, ptPreviewMeta, previewCharacter, dir8, bakeSettings, themeTerrainPalette, useAtlasPreview]);

  // Show the LAST PT frame while a new bake is in flight (stale-while-revalidate)
  // instead of flashing the CPU canvas bake; CPU bake only for the very first
  // paint, canvas2d renderer, or PT failure.
  const activePreview =
    !useAtlasPreview && ptSettings.renderer === 'webgl2' && ptPreview ? ptPreview.data : bakedPreview;
  const atlasView = useAtlasPreview && atlasPreview && atlasPreview.regId === canonicalSelectedSlot ? atlasPreview : null;

  const zoomScale = (imgPending ? 800 : previewZoomPct) / 400; // pending image: preview zoomed in to judge weapon grip
  const zoomedDrawW = Math.max(1, Math.round((atlasView ? atlasView.baseW : activePreview.cw) * zoomScale));
  const zoomedDrawH = Math.max(1, Math.round((atlasView ? atlasView.baseH : activePreview.ch) * zoomScale));
  const previewCanvasW = zoomedDrawW + 24;
  const previewCanvasH = zoomedDrawH + 24;

  useEffect(() => {
    const el = previewBoxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const step = e.deltaY < 0 ? 50 : -50;
      setPreviewZoomPct((prev) => Math.max(100, Math.min(1200, Math.round((prev + step) / 25) * 25)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Re-center viewport when zoomed image exceeds preview box size
  useEffect(() => {
    const el = previewBoxRef.current;
    if (!el) return;
    el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
    el.scrollTop = Math.max(0, (el.scrollHeight - el.clientHeight) / 2);
  }, [previewCanvasW, previewCanvasH]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const W = previewCanvasW;
    const H = previewCanvasH;
    const dur = atlasView ? atlasView.dur : activePreview.dur;

    const mkCanvas = () => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      return c;
    };
    const assetFrames: HTMLCanvasElement[] = [];
    const shadowFrames: HTMLCanvasElement[] = [];
    const compFrames: HTMLCanvasElement[] = [];
    if (atlasView) {
      const ox = 12 + atlasView.maxL * zoomScale;
      const oy = 12 + atlasView.maxT * zoomScale;
      const drawRect = (fctx: CanvasRenderingContext2D, img: CanvasImageSource, r: PreviewAtlasRect) => {
        const p = r.ppv || 1;
        const scale = zoomScale / p;
        const dw = Math.max(1, Math.round(r.w * scale));
        const dh = Math.max(1, Math.round(r.h * scale));
        const dx = Math.round(ox - r.anchorX * dw);
        const dy = Math.round(oy - r.anchorY * dh);
        const smooth = !(scale >= 1 && Math.abs(scale - Math.round(scale)) < 1e-6);
        fctx.imageSmoothingEnabled = smooth;
        if (smooth) fctx.imageSmoothingQuality = 'high';
        fctx.drawImage(img, r.x, r.y, r.w, r.h, dx, dy, dw, dh);
      };
      for (const fr of atlasView.frames) {
        const ac = mkCanvas();
        const actx = ac.getContext('2d');
        if (actx) drawRect(actx, atlasView.canvas, fr.sprite);
        const sc = mkCanvas();
        if (fr.shadow && fr.shadowCanvas) {
          const sctx = sc.getContext('2d');
          if (sctx) drawRect(sctx, fr.shadowCanvas, { ...fr.shadow, x: 0, y: 0 });
        }
        const cc = mkCanvas();
        const cctx = cc.getContext('2d');
        if (cctx) {
          if (fr.shadow && fr.shadowCanvas) drawRect(cctx, fr.shadowCanvas, { ...fr.shadow, x: 0, y: 0 });
          drawRect(cctx, atlasView.canvas, fr.sprite);
        }
        assetFrames.push(ac);
        shadowFrames.push(sc);
        compFrames.push(cc);
      }
    } else {
      const { frames } = activePreview;
      for (const fr of frames) {
        const fc = mkCanvas();
        const fctx = fc.getContext('2d');
        if (fctx) {
          if (zoomScale >= 1) {
            fctx.imageSmoothingEnabled = false;
          } else {
            fctx.imageSmoothingEnabled = true;
            fctx.imageSmoothingQuality = 'high';
          }
          const dw = Math.max(1, Math.round(fr.w * zoomScale));
          const dh = Math.max(1, Math.round(fr.h * zoomScale));
          const ox = Math.floor((W - dw) / 2);
          const oy = Math.floor((H - dh) / 2);
          fctx.drawImage(activePreview.canvas, fr.x, fr.y, fr.w, fr.h, ox, oy, dw, dh);
        }
        assetFrames.push(fc);
        shadowFrames.push(mkCanvas());
        compFrames.push(fc);
      }
    }

    let lastDrawnIdx = -1;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (playingRef.current && dur > 0.01) timeRef.current += dt;
      const idx =
        compFrames.length > 1 && dur > 0.01
          ? Math.min(
              compFrames.length - 1,
              Math.floor((((timeRef.current % dur) + dur) % dur / dur) * compFrames.length),
            )
          : 0;
      if (idx !== lastDrawnIdx) {
        const paint = (ref: { current: HTMLCanvasElement | null }, frames: HTMLCanvasElement[]) => {
          const canvas = ref.current;
          if (!canvas || !frames[idx]) return;
          if (canvas.width !== W || canvas.height !== H) {
            canvas.width = W;
            canvas.height = H;
          }
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.imageSmoothingEnabled = false;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(frames[idx], 0, 0);
        };
        paint(assetCanvasRef, assetFrames);
        paint(shadowCanvasRef, shadowFrames);
        paint(canvasRef, compFrames);
        lastDrawnIdx = idx;
      }
      setDisplayTime((prev) => (Math.abs(prev - timeRef.current) > 0.04 ? timeRef.current % 1000 : prev));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [activePreview, atlasView, zoomScale, previewCanvasW, previewCanvasH]);

  const pushSystem = useCallback((text: string, isError = false) => {
    setMessages((prev) => [...prev, { id: uid(), role: 'system', text, at: Date.now(), isError }]);
  }, []);

  const applyCharacter = useCallback((char: VoxelCharacter, note?: string) => {
    setCurrent(char);
    setAssetNameDraft((prev) => prev || char.name || '');
    if (note) pushSystem(note);
    timeRef.current = 0;
  }, [pushSystem]);

  // Paste a voxel asset JSON, a V4 mesh JSON (forge-mesh-v4 / Mars V4 / dustforge)
  // or a theme file (`entries[].character` / `assetsV4[]` / `entries[].v4`) straight into the preview.
  const pasteJsonFromClipboard = useCallback(async () => {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      text = window.prompt(
        L('Clipboard tidak bisa dibaca otomatis. Tempel JSON di sini:', 'Clipboard could not be read automatically. Paste the JSON here:'),
      ) ?? '';
    }
    if (!text.trim()) {
      flashPasteNotice(L('Clipboard kosong', 'Clipboard is empty'), true);
      return;
    }
    try {
      let parsed: unknown = JSON.parse(text);
      if (typeof parsed === 'string') parsed = JSON.parse(parsed);
      const preferredSlot = slotChoice !== 'none' ? (resolveRegistryId(slotChoice) ?? slotChoice) : undefined;

      // --- V4 mesh path: forge-mesh-v4, Mars V4 primitives, dustforge, assetsV4[],
      // entries[].v4 or a studio theme that embeds the mesh in `character.__v4`.
      const v4 = extractV4SourceFromPaste(parsed, preferredSlot);
      if (v4) {
        const assetLabel = String(v4.src.name ?? v4.src.id ?? 'aset');
        const scaleText = window.prompt(
          L(
            `Skala V4 untuk "${assetLabel}" (1 = ukuran asli, 2 = 2× lebih besar):`,
            `V4 scale for "${assetLabel}" (1 = original size, 2 = 2× larger):`,
          ),
          String(v4AssetScale(v4.src)),
        );
        if (scaleText === null) {
          flashPasteNotice(L('Paste V4 dibatalkan', 'V4 paste cancelled'));
          return;
        }
        const trimmedScale = scaleText.replace(',', '.').trim();
        const parsedScale = trimmedScale === '' ? 1 : Number(trimmedScale);
        if (!Number.isFinite(parsedScale) || parsedScale <= 0) {
          flashPasteNotice(`${L('Skala V4 tidak valid', 'Invalid V4 scale')}: ${scaleText}`, true);
          return;
        }
        const voxelScale = Math.round(Math.max(0.1, Math.min(8, parsedScale)) * 1000) / 1000;
        // Store the requested scale in the V4 JSON; the voxelizer, AABB proxy framing
        // and direct V4 renderer all read `voxelScale` (2 = asset twice as large).
        v4.src.voxelScale = voxelScale;
        const proxy = buildV4BoundsProxy(v4.src, { voxelCm: 10 }) as unknown as VoxelCharacter;
        const regId = resolveRegistryId(String(v4.src.registryId ?? '')) ?? String(v4.src.registryId ?? '');
        const def = regId ? VOXEL_REGISTRY_BY_ID[regId] : undefined;
        setPasteHistory((prev) => {
          if (prev[0]?.character === current) return prev;
          return [
            { id: uid(), at: Date.now(), label: current.name ?? L('Voxel', 'Voxel'), character: current },
            ...prev,
          ].slice(0, 25);
        });
        if (def) setSlotChoice(def.id);
        applyCharacter(proxy);
        soundFX.playClick();
        const mode = ptSettings.v4RenderMode ?? (ptSettings.v4UsePT ? 'v4_pt' : 'v4_fast');
        const rendererNote = ptSettings.renderer === 'canvas2d'
          ? ` · ⚠ ${L('mesh V4 butuh Renderer WebGL2', 'V4 mesh needs the WebGL2 renderer')}`
          : '';
        const slotNote = def
          ? ''
          : ` · ⚠ ${L('pilih slot aset dulu (mis. prop.flora.tall) agar Apply ke Tema + Bake memakai aset ini', 'pick an asset slot first (e.g. prop.flora.tall) so Apply to Theme + Bake use this asset')}`;
        flashPasteNotice(
          `✓ ${L('JSON V4 ditempel', 'V4 JSON pasted')} (${v4.origin}): ${proxy.name ?? 'V4'} · ${L('skala', 'scale')} ×${voxelScale} · ${L('render', 'render')} ${mode}${rendererNote}${slotNote}`,
          ptSettings.renderer === 'canvas2d' || !def,
        );
        return;
      }

      // --- Voxel path ---
      const container = parsed as {
        character?: unknown;
        entries?: Array<{ character?: unknown; registryId?: string }>;
      } | null;
      const entries = Array.isArray(container?.entries) ? container.entries : [];
      const preferredEntry = preferredSlot
        ? entries.find((e) => (resolveRegistryId(String(e?.registryId ?? '')) ?? String(e?.registryId ?? '')) === preferredSlot)
        : undefined;
      const candidate =
        (Array.isArray(parsed) ? (parsed[0] as { character?: unknown } | undefined)?.character : undefined) ??
        container?.character ??
        preferredEntry?.character ??
        entries[0]?.character ??
        parsed;
      const kind = inferKind(candidate as VoxelCharacter);
      const { character, fixes } = repairCharacter(candidate, kind);
      if (!character) {
        flashPasteNotice(
          `${L('JSON bukan aset voxel/V4 valid', 'JSON is not a valid voxel/V4 asset')}: ${fixes.join(', ') || '—'}`,
          true,
        );
        return;
      }
      const check = validateCharacter(character, kind);
      const name = character.name ?? L('aset', 'asset');
      // Keep the version being replaced so the user can roll back if the paste breaks the asset.
      setPasteHistory((prev) => {
        if (prev[0]?.character === current) return prev;
        return [
          { id: uid(), at: Date.now(), label: current.name ?? L('Voxel', 'Voxel'), character: current },
          ...prev,
        ].slice(0, 25);
      });
      applyCharacter(character);
      soundFX.playClick();
      if (check.errors.length === 0) {
        flashPasteNotice(
          `✓ ${L('JSON ditempel', 'JSON pasted')}: ${name}${fixes.length > 0 ? ` · ${fixes.length} ${L('perbaikan otomatis', 'auto-fixes')}` : ''} · ${L('bisa rollback via Histori', 'rollback via History')}`,
        );
      } else {
        flashPasteNotice(
          `⚠ ${name} ${L('ditempel dengan', 'pasted with')} ${check.errors.length} error (${check.errors[0]}) · ${L('bisa rollback via Histori', 'rollback via History')}`,
          true,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      flashPasteNotice(`${L('Paste JSON gagal', 'Paste JSON failed')}: ${msg}`, true);
    }
  }, [applyCharacter, current, flashPasteNotice, lang, ptSettings, slotChoice]);

  // Restore a previous preview version; the current one goes back into the history (undo-able).
  const restorePasteVersion = useCallback((entryId: string) => {
    const entry = pasteHistory.find((e) => e.id === entryId);
    if (!entry) return;
    if (imgPending) setImgPending(null);
    setPasteHistory((prev) => [
      { id: uid(), at: Date.now(), label: current.name ?? L('Voxel', 'Voxel'), character: current },
      ...prev.filter((e) => e.id !== entryId),
    ].slice(0, 25));
    applyCharacter(entry.character);
    soundFX.playClick();
    flashPasteNotice(`↩ ${L('Rollback ke', 'Rolled back to')} ${entry.label}`);
  }, [applyCharacter, current, flashPasteNotice, lang, pasteHistory, imgPending]);

  // Push current into history then swap in (used by paste-like flows: paste, image-use).
  const applyWithHistory = useCallback((next: VoxelCharacter, note: string) => {
    setPasteHistory((prev) => {
      if (prev[0]?.character === current) return prev;
      return [
        { id: uid(), at: Date.now(), label: current.name ?? L('Voxel', 'Voxel'), character: current },
        ...prev,
      ].slice(0, 25);
    });
    applyCharacter(next);
    flashPasteNotice(note);
  }, [applyCharacter, current, flashPasteNotice, lang]);

  // Image tab: 2x4 sheet -> voxel character (converted to battle1 rotation order).
  const convertImageToCharacter = useCallback((imgEl: HTMLImageElement): VoxelCharacter | null => {
    try {
      const built = reconstruct2x4ImageToVoxelCharacter(
        imgEl as any,
        imgHeight,
        imgColors,
        current.name || (lang === 'en' ? 'image_unit' : 'unit_gambar'),
        imgPoseMode + (imgWeaponType !== 'auto' ? ':' + imgWeaponType : ''),
        imgKind,
      );
      if (!built) return null;
      const armZ = (built as any)?.animations?.rest?.tracks?.armR?.[0]?.[1]?.[2];
      const gripped = applyImageWeaponGrip(built as unknown as VoxelCharacter, imgGrip, typeof armZ === 'number' ? armZ : 74, imgSpin90);
      const wp = (gripped as any).parts?.weaponR;
      if (wp && (imgGripX || imgGripY || imgGripZ)) {
        wp.offset = [
          Math.round(wp.offset[0] + imgGripX + (imgGripX ? 0 : 0)),
          Math.round(wp.offset[1] + imgGripY),
          Math.round(wp.offset[2] + imgGripZ),
        ];
        wp.pivot = [
          Math.round(wp.pivot[0] * 100) / 100,
          wp.pivot[1],
          wp.pivot[2],
        ];
      }
      // Skip generated animation: reuse the active asset's animations (same slot).
      if (imgUseOldAnims && current.animations) {
        (gripped as any).animations = current.animations;
      }
      return gripped;
    } catch {
      return null;
    }
  }, [current.animations, current.name, imgColors, imgGrip, imgGripX, imgGripY, imgGripZ, imgHeight, imgKind, imgPoseMode, imgSpin90, imgUseOldAnims, imgWeaponType, lang]);

  const loadImageEl = useCallback((blob: Blob): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image load failed')); };
    img.src = url;
  }), []);

  const handleImageBlob = useCallback(async (blob: Blob) => {
    soundFX.playClick();
    imgSourceRef.current = { url: URL.createObjectURL(blob), blob };
    setImgSourceUrl(imgSourceRef.current.url);
    const img = await loadImageEl(blob);
    const next = convertImageToCharacter(img);
    if (!next) {
      flashPasteNotice(L('Gambar tidak bisa dikonversi (butuh sheet 2×4).', 'Image could not be converted (needs a 2×4 sheet).'), true);
      return;
    }
    const kind = inferKind(next);
    const { character, fixes } = repairCharacter(next, kind);
    if (!character) {
      flashPasteNotice(`${L('Hasil konversi tidak valid', 'Converted result invalid')}: ${fixes.join(', ') || '—'}`, true);
      return;
    }
    setImgPrePending(current);
    setImgPending(character);
    soundFX.playClick();
    flashPasteNotice(`✓ ${L('Gambar dikonversi', 'Image converted')}: ${character.name ?? 'voxel'} · ${L('klik Pakai Ini untuk memuat ke preview', 'click Use This to load into the preview')}`);
  }, [convertImageToCharacter, current, flashPasteNotice, lang, loadImageEl]);

  // Re-convert the same dropped image whenever a parameter changes (height/colors/pose/grip/fine-tune).
  const retraceImageWithParams = useCallback(async () => {
    const source = imgSourceRef.current;
    if (!source) return;
    const img = await loadImageEl(source.blob);
    const next = convertImageToCharacter(img);
    if (!next) return;
    const kind = inferKind(next);
    const { character } = repairCharacter(next, kind);
    if (!character) return;
    setImgPrePending(current);
    setImgPending(character);
  }, [convertImageToCharacter, current, loadImageEl]);

  useEffect(() => {
    void retraceImageWithParams();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imgHeight, imgColors, imgPoseMode, imgGrip, imgSpin90, imgGripX, imgGripY, imgGripZ, imgWeaponType, imgKind, imgUseOldAnims]);

  const applyPendingImage = useCallback(() => {
    if (!imgPending) return;
    const finalName = assetNameDraft.trim() || imgPending.name;
    const next: VoxelCharacter = finalName && finalName !== imgPending.name ? { ...imgPending, name: finalName } : imgPending;
    const name = next.name ?? L('aset', 'asset');
    setImgPrePending(current);
    setPasteHistory((prev) =>
      prev[0]?.character === current
        ? prev
        : [{ id: uid(), at: Date.now(), label: current.name ?? L('Voxel', 'Voxel'), character: current }, ...prev].slice(0, 25),
    );
    applyCharacter(next);
    setImgPending(null);
    soundFX.playClick();
    flashPasteNotice(`✓ ${L('Gambar dimuat ke preview', 'Image loaded into preview')}: ${name} · ${L('bisa rollback via tombol Revert di tab Image', 'rollback via the Revert button in the Image tab')}`);
  }, [applyCharacter, assetNameDraft, current, flashPasteNotice, imgPending, lang]);

  // Revert the preview to the exact asset shown before the last image load/"Use This".
  const revertImagePending = useCallback(() => {
    if (!imgPrePending) return;
    setImgPending(null);
    applyCharacter(imgPrePending);
    setImgPrePending(null);
    soundFX.playClick();
    flashPasteNotice(`↩ ${L('Revert ke', 'Reverted to')} ${imgPrePending.name ?? 'Voxel'}`);
  }, [applyCharacter, flashPasteNotice, imgPrePending, lang]);

  const syncPreviewToTheme = useCallback(
    (entries: VoxelLibraryEntry[], preferredSlot?: string) => {
      const targetId =
        (preferredSlot && preferredSlot !== 'none' ? resolveRegistryId(preferredSlot) : null) ?? 'char.melee';
      const match =
        entries.find((e) => resolveRegistryId(e.registryId) === targetId) ??
        entries.find((e) => e.registryId?.startsWith('char.')) ??
        entries[0];
      if (match?.character) {
        const regId = resolveRegistryId(match.registryId) ?? targetId;
        if (regId) setSlotChoice(regId);
        applyCharacter(match.character);
        setPreviewAnim('rest');
        return;
      }
      const builtin = buildAssetById(targetId);
      const def = VOXEL_REGISTRY_BY_ID[targetId];
      if (builtin && def) {
        setSlotChoice(def.id);
        applyCharacter(builtin);
        setPreviewAnim('rest');
      }
    },
    [applyCharacter],
  );

  const loadRegistryPreset = (registryId: string) => {
    const canonical = resolveRegistryId(registryId) ?? registryId;
    const def = VOXEL_REGISTRY_BY_ID[canonical] ?? VOXEL_REGISTRY_BY_ID[registryId];
    const saved = library.find((e) => (resolveRegistryId(e.registryId) ?? e.registryId) === canonical);
    const char = saved?.character ?? buildAssetById(canonical);
    if (!def || !char) return;
    soundFX.playClick();
    setSlotChoice(def.id);
    setAssetNameDraft(saved?.name ?? char.name ?? '');
    applyCharacter(char);
    setPreviewAnim('rest');
  };

  const hasLlmConfig = Boolean(
    settings.baseUrl.trim() &&
    settings.model.trim() &&
    (settings.apiKey.trim() || /localhost|127\.0\.0\.1/.test(settings.baseUrl)),
  );

  const sendPromptRequest = async (overrideText?: string, forceInstant = false) => {
    const text = (overrideText ?? input).trim();
    if (!text || busy) return;
    const userMsg: PromptChatMessage = { id: uid(), role: 'user', at: Date.now(), text };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');

    if (forceInstant || !hasLlmConfig) {
      const promptOut = buildExternalAgentPrompt(text);
      setMessages((prev) => [
        ...prev,
        { id: uid(), role: 'assistant', at: Date.now(), text: promptOut, isPrompt: true },
      ]);
      soundFX.playClick();
      return;
    }

    setBusy(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const wireMessages = [
        { role: 'system' as const, content: EXTERNAL_AGENT_PROMPT_ARCHITECT_SYSTEM },
        ...nextHistory
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .slice(-6)
          .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.text })),
      ];
      const reply = (await chatVoxelLLM(settings, wireMessages, ctrl.signal)).trim();
      setMessages((prev) => [
        ...prev,
        {
          id: uid(),
          role: 'assistant',
          at: Date.now(),
          text: reply || buildExternalAgentPrompt(text),
          isPrompt: true,
        },
      ]);
      soundFX.playHorn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (ctrl.signal.aborted) {
        pushSystem(`${L('Dibatalkan', 'Cancelled')}.`);
      } else {
        pushSystem(`${L('LLM gagal, memakai template instan', 'LLM failed, using instant template')}: ${msg}`, true);
        setMessages((prev) => [
          ...prev,
          { id: uid(), role: 'assistant', at: Date.now(), text: buildExternalAgentPrompt(text), isPrompt: true },
        ]);
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const testConnection = async () => {
    setTesting(true);
    try {
      const list = await fetchLlmModels(settings);
      setModels(list);
      pushSystem(list.length
        ? `${L('Terhubung', 'Connected')}. ${list.length} model. ${L('Contoh', 'Examples')}: ${list.slice(0, 5).join(', ')}`
        : L('Terhubung, tapi daftar model kosong (beberapa provider tidak expose /models).', 'Connected, but model list empty (some providers do not expose /models).'));
    } catch (err) {
      pushSystem(`${L('Gagal terhubung', 'Connection failed')}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTesting(false);
    }
  };

  const bakeAutoSaveTimerRef = useRef<number | null>(null);
  const pendingBakePayloadRef = useRef<{
    themeId: string;
    bakeSettings: VoxelBakeSettings;
    ptSettings: VoxelPTBakeSettings;
    uiTheme?: ThemeUiTheme;
    textConfig?: VoxelThemeTextConfig;
  } | null>(null);

  const flushPendingBakeSave = useCallback(async () => {
    if (bakeAutoSaveTimerRef.current !== null) {
      window.clearTimeout(bakeAutoSaveTimerRef.current);
      bakeAutoSaveTimerRef.current = null;
    }
    const pending = pendingBakePayloadRef.current;
    pendingBakePayloadRef.current = null;
    if (!pending) return;
    try {
      await saveServerVoxelThemeBakeSettings(pending.themeId, pending.bakeSettings, {
        ptBakeSettings: pending.ptSettings,
        ...(pending.uiTheme ? { uiTheme: pending.uiTheme } : {}),
        fallbackTextConfig: pending.textConfig,
      });
    } catch {
      // keep localStorage copy intact if offline / static mode
    }
  }, []);

  const scheduleBakeAutoSave = useCallback(
    (
      _themeId: string,
      _nextBake: VoxelBakeSettings,
      _nextPt: VoxelPTBakeSettings,
      _nextUi?: ThemeUiTheme,
      _nextTextConfig?: VoxelThemeTextConfig,
    ) => {
      // Disabled intentionally: server theme JSON is only updated via manual Save / Bake actions.
      pendingBakePayloadRef.current = null;
      if (bakeAutoSaveTimerRef.current !== null) {
        window.clearTimeout(bakeAutoSaveTimerRef.current);
        bakeAutoSaveTimerRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    return () => {
      void flushPendingBakeSave();
    };
  }, [flushPendingBakeSave]);

  const applyLoadedThemeData = useCallback((themeId: string, data: Awaited<ReturnType<typeof fetchServerVoxelTheme>>) => {
    const nextEntries = data.entries ?? [];
    setLibrary(nextEntries);
    setThemeTextConfig(data.textConfig ?? readLocalThemeTextConfig(themeId) ?? {});
    setThemeMusic(data.music);
    setThemeSfx(data.sfx);
    setThemeFactions(data.factions);
    const localUi = readLocalThemeUiTheme(themeId);
    const nextUiTheme = localUi ?? data.uiTheme;
    setThemeUiTheme(nextUiTheme);
    const serverPaletteBase = normalizeThemeTerrainPalette(
      resolveThemeTerrainPalette({ id: themeId, name: data.name ?? themeId, terrainPalette: data.terrainPalette }),
    );
    const localPalette = readLocalThemeTerrainPalette(themeId);
    const nextPalette = localPalette
      ? normalizeThemeTerrainPalette({ ...serverPaletteBase, ...localPalette })
      : serverPaletteBase;
    setThemeTerrainPalette(nextPalette);
    applyThemeUiTheme(nextUiTheme, nextPalette);
    soundFX.setThemeAudio(data.music ?? null, data.sfx ?? null, themeId);
    setPlayingMusicSlot(null);

    const serverBake = data.bakeSettings ?? data.textConfig?.bakeSettings;
    const localBake = readLocalThemeBakeSettings(themeId);
    // TEMA MENANG (Ryan 20 Des 2026): field yang ada di JSON tema dipakai,
    // localStorage hanya mengisi field yang belum ada di tema (tema lama tanpa
    // ppv*). Dulu local menang penuh — PC lain yang local-nya masih default
    // menimpa slider custom dari tema, lalu sync-back menimpa JSON tema.
    const mergedBake = normalizeVoxelBakeSettings(localBake ? { ...localBake, ...(serverBake ?? {}) } : serverBake);
    setBakeSettings(mergedBake);

    const serverPt = data.ptBakeSettings ?? data.textConfig?.ptBakeSettings;
    const localPt = readLocalThemePTSettings(themeId);
    const mergedPt = normalizeVoxelPTBakeSettings(
      localPt ? { ...(serverPt ?? {}), ...localPt } : (serverPt ?? readPTBakeSettings()),
    );
    setPTSettings(mergedPt);

    // Baseline for the explicit Save button: palette stays dirty until saved
    // through the button, while auto-saved bake/PT/UI values start clean.
    setThemeSaveSnapshot({
      bakeSettings: mergedBake,
      ptSettings: mergedPt,
      uiTheme: nextUiTheme,
      terrainPalette: serverPaletteBase,
    });

    // Sync any newer local edits back up to server so theme JSON never drifts stale
    if (localUi && (!data.uiTheme || JSON.stringify(localUi) !== JSON.stringify(data.uiTheme))) {
      void saveServerVoxelThemeUiTheme(themeId, localUi).catch(() => {});
    }
    if (localBake || localPt) {
      const serverNormBake = serverBake ? normalizeVoxelBakeSettings(serverBake) : null;
      const serverNormPt = serverPt ? normalizeVoxelPTBakeSettings(serverPt) : null;
      // Sync-back hanya kalau server BELUM punya bakeSettings, atau merged
      // mengisi field yang server tidak punya (tema lama tanpa ppv*) — karena
      // merged di atas tema-menang, beda vs server HANYA bisa dari itu.
      // Kalau server sudah punya nilai ppv, local yang beda TIDAK ditimpa ke server.
      const bakeDiffers = Boolean(localBake && (!serverNormBake || JSON.stringify(mergedBake) !== JSON.stringify(serverNormBake)));
      if (serverNormBake && localBake) writeLocalThemeBakeSettings(themeId, mergedBake);
      const ptDiffers = Boolean(localPt && (!serverNormPt || JSON.stringify(mergedPt) !== JSON.stringify(serverNormPt)));
      if (bakeDiffers || ptDiffers) {
        void saveServerVoxelThemeBakeSettings(themeId, mergedBake, {
          ptBakeSettings: mergedPt,
          ...(nextUiTheme ? { uiTheme: nextUiTheme } : {}),
          fallbackTextConfig: data.textConfig,
        }).catch(() => {});
      }
    }

    setSelectedThemeId(themeId);
    syncPreviewToTheme(nextEntries, slotChoiceRef.current);
  }, [syncPreviewToTheme]);

  const loadThemeEntries = useCallback(async (themeId: string) => {
    setThemeBusy(true);
    setServerError('');
    try {
      await flushPendingBakeSave();
      const data = await fetchServerVoxelTheme(themeId);
      applyLoadedThemeData(themeId, data);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setThemeBusy(false);
    }
  }, [applyLoadedThemeData, flushPendingBakeSave]);

  const refreshServerThemes = useCallback(async (preferThemeId?: string) => {
    setThemeBusy(true);
    setServerError('');
    try {
      await flushPendingBakeSave();
      const res = await listServerVoxelThemes();
      setThemes(res.themes);
      setActiveThemeId(res.activeThemeId);
      const target = preferThemeId && res.themes.some((t) => t.id === preferThemeId)
        ? preferThemeId
        : res.activeThemeId;
      if (!preferThemeId) {
        onThemeChanged?.(res.activeThemeId);
      }
      const data = await fetchServerVoxelTheme(target);
      applyLoadedThemeData(target, data);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
      setLibrary(readLegacyLocalLibrary());
    } finally {
      setThemeBusy(false);
    }
  }, [applyLoadedThemeData, flushPendingBakeSave, onThemeChanged]);

  useEffect(() => {
    void refreshServerThemes(initialThemeId);
  }, [initialThemeId, refreshServerThemes]);

  // Save the previewed asset into the selected theme slot (server PUT merges text/music/factions).
  const applyCurrentToTheme = useCallback(async () => {
    const targetSlot = slotChoice !== 'none' ? (resolveRegistryId(slotChoice) ?? slotChoice) : null;
    if (!targetSlot) {
      flashPasteNotice(L('Pilih slot aset dulu di daftar kanan', 'Pick an asset slot in the right list first'), true);
      return;
    }
    const def = VOXEL_REGISTRY_BY_ID[targetSlot];
    if (!def) {
      flashPasteNotice(`${L('Slot tidak dikenal', 'Unknown slot')}: ${targetSlot}`, true);
      return;
    }
    setApplyingAsset(true);
    setServerError('');
    try {
      const themeName = themes.find((t) => t.id === selectedThemeId)?.name ?? selectedThemeId;
      const now = Date.now();
      const entry: VoxelLibraryEntry = {
        id: `vox_${now}_${targetSlot.replace(/[^\w-]+/g, '_')}`,
        name: current.name?.trim() || (lang === 'en' ? def.label.en : def.label.id),
        at: now,
        character: current,
        assetKind: inferKind(current),
        themeId: selectedThemeId,
        registryId: def.id,
        gameSlot: def.gameSlot,
      };
      const idx = library.findIndex((e) => (resolveRegistryId(e.registryId) ?? e.registryId) === targetSlot);
      const nextEntries = idx >= 0
        ? library.map((e, i) => (i === idx ? entry : e))
        : [...library, entry];
      await saveServerVoxelTheme(selectedThemeId, {
        name: themeName,
        entries: nextEntries,
        bakeSettings,
        ptBakeSettings: ptSettings,
        ...(themeUiTheme ? { uiTheme: themeUiTheme } : {}),
        terrainPalette: normalizeThemeTerrainPalette(themeTerrainPalette),
        activate: false,
      });
      writeLocalThemeTerrainPalette(selectedThemeId, normalizeThemeTerrainPalette(themeTerrainPalette));
      setLibrary(nextEntries);
      await refreshServerThemes(selectedThemeId);
      soundFX.playHorn();
      flashPasteNotice(`✓ ${L('Disimpan ke tema', 'Saved to theme')} "${themeName}" → ${targetSlot}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setServerError(`${L('Simpan ke tema gagal', 'Save to theme failed')}: ${msg}`);
      flashPasteNotice(`${L('Simpan ke tema gagal', 'Save to theme failed')}: ${msg}`, true);
    } finally {
      setApplyingAsset(false);
    }
  }, [bakeSettings, current, flashPasteNotice, lang, library, ptSettings, refreshServerThemes, selectedThemeId, slotChoice, themeTerrainPalette, themeUiTheme, themes]);

  const activateSelectedTheme = async () => {
    setThemeBusy(true);
    setServerError('');
    try {
      await flushPendingBakeSave();
      await activateServerVoxelTheme(selectedThemeId);
      setActiveThemeId(selectedThemeId);
      onThemeChanged?.(selectedThemeId);
      pushSystem(`${L('Tema aktif game diubah ke', 'Active game theme set to')}: ${themes.find((t) => t.id === selectedThemeId)?.name ?? selectedThemeId}`);
      soundFX.playHorn();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setThemeBusy(false);
    }
  };

  const libraryByRegistryId = useMemo(() => {
    const map = new Map<string, VoxelLibraryEntry>();
    for (const e of library) {
      const canonical = resolveRegistryId(e.registryId) ?? e.registryId;
      if (canonical && !map.has(canonical)) map.set(canonical, e);
    }
    return map;
  }, [library]);

  const markAutoSavedSettings = (nextBake: VoxelBakeSettings, nextPt: VoxelPTBakeSettings, nextUi?: ThemeUiTheme) => {
    // Bake/PT/UI edits are auto-saved; keep them out of the explicit-save dirty
    // state so only explicit fields (terrain palette) keep the Save button blinking.
    setThemeSaveSnapshot((prev) =>
      prev
        ? {
            ...prev,
            bakeSettings: normalizeVoxelBakeSettings(nextBake),
            ptSettings: normalizeVoxelPTBakeSettings(nextPt),
            ...(nextUi !== undefined ? { uiTheme: nextUi } : {}),
          }
        : prev,
    );
  };

  const updateBakeSetting = <K extends keyof VoxelBakeSettings>(key: K, value: VoxelBakeSettings[K]) => {
    const next = normalizeVoxelBakeSettings({ ...bakeSettings, [key]: value });
    setBakeSettings(next);
    writeLocalThemeBakeSettings(selectedThemeId, next);
    scheduleBakeAutoSave(selectedThemeId, next, ptSettings, themeUiTheme, themeTextConfig);
    markAutoSavedSettings(next, ptSettings, themeUiTheme);
  };

  const setClipFrameOverride = (anim: string, value: number | null) => {
    if (!selectedSlotDef) return;
    const key = `${selectedSlotDef.id}:${anim}`;
    const next = { ...(bakeSettings.clipFrames ?? {}) };
    if (value === null) delete next[key];
    else next[key] = Math.max(1, Math.min(8, Math.round(value)));
    updateBakeSetting('clipFrames', Object.keys(next).length ? next : undefined);
  };

  const updatePTSetting = <K extends keyof VoxelPTBakeSettings>(key: K, value: VoxelPTBakeSettings[K]) => {
    const next = normalizeVoxelPTBakeSettings({ ...ptSettings, [key]: value });
    setPTSettings(next);
    writeLocalThemePTSettings(selectedThemeId, next);
    writePTBakeSettings(next);
    scheduleBakeAutoSave(selectedThemeId, bakeSettings, next, themeUiTheme, themeTextConfig);
    markAutoSavedSettings(bakeSettings, next, themeUiTheme);
  };

  const updateTerrainPaletteColor = (key: ThemeTerrainPaletteKey, hex: string) => {
    setThemeTerrainPalette((prev) => {
      const next = normalizeThemeTerrainPalette({ ...prev, [key]: hex });
      writeLocalThemeTerrainPalette(selectedThemeId, next);
      return next;
    });
  };

  /** Ryan 19 Des: kontras/variasi tekstur detail tanah (0 lembut — 2 kasar). */
  const updateTerrainPaletteDetail = (v: number) => {
    setThemeTerrainPalette((prev) => {
      const next = normalizeThemeTerrainPalette({ ...prev, detailContrast: v });
      writeLocalThemeTerrainPalette(selectedThemeId, next);
      return next;
    });
  };

  const resetTerrainPalette = () => {
    const next = normalizeThemeTerrainPalette(DEFAULT_TERRAIN_PALETTE);
    setThemeTerrainPalette(next);
    writeLocalThemeTerrainPalette(selectedThemeId, next);
  };

  const themePaletteDirty = Boolean(
    themeSaveSnapshot && !terrainPaletteEquals(themeTerrainPalette, themeSaveSnapshot.terrainPalette),
  );
  const themeSaveDirty = Boolean(
    themeSaveSnapshot &&
      (themePaletteDirty ||
        JSON.stringify(normalizeVoxelBakeSettings(bakeSettings)) !== JSON.stringify(themeSaveSnapshot.bakeSettings) ||
        JSON.stringify(normalizeVoxelPTBakeSettings(ptSettings)) !== JSON.stringify(themeSaveSnapshot.ptSettings) ||
        JSON.stringify(themeUiTheme ?? null) !== JSON.stringify(themeSaveSnapshot.uiTheme ?? null)),
  );

  const activeUiPresetId = useMemo(() => findUiThemePresetId(themeUiTheme), [themeUiTheme]);

  const selectUiThemePreset = async (presetId: string) => {
    const preset = UI_THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    soundFX.playClick();
    setThemeUiTheme(preset.theme);
    writeLocalThemeUiTheme(selectedThemeId, preset.theme);
    applyThemeUiTheme(preset.theme);
    setSavingUiTheme(true);
    try {
      await saveServerVoxelThemeUiTheme(selectedThemeId, preset.theme);
      setThemeSaveSnapshot((prev) => (prev ? { ...prev, uiTheme: preset.theme } : prev));
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingUiTheme(false);
    }
  };

  const selectedThemeSummary = useMemo(
    () => themes.find((t) => t.id === selectedThemeId),
    [themes, selectedThemeId],
  );

  useEffect(() => {
    const stored = readLightingBaseline(selectedThemeId);
    setLightingBaseline(
      stored ?? pickLighting(normalizeVoxelBakeSettings(readLocalThemeBakeSettings(selectedThemeId))),
    );
  }, [selectedThemeId]);

  const lightingDirty = Boolean(lightingBaseline && !lightingEqual(lightingBaseline, pickLighting(bakeSettings)));

  const resetOldLighting = () => {
    const baseline = lightingBaseline;
    setBakeSettings((prev) => {
      const next = normalizeVoxelBakeSettings({
        ...prev,
        ...(baseline ?? pickLighting(DEFAULT_VOXEL_BAKE_SETTINGS)),
      });
      writeLocalThemeBakeSettings(selectedThemeId, next);
      return next;
    });
  };

  const resolvedThemeCast = useMemo(
    () =>
      resolveThemeFactionsAndActors(
        {
          id: selectedThemeId,
          name: selectedThemeSummary?.name ?? selectedThemeId,
          updatedAt: 0,
          entries: library,
          textConfig: themeTextConfig,
          factions: themeFactions,
        },
        selectedThemeId,
        CAMPAIGN_PACKS[0].factions,
        CAMPAIGN_PACKS[0].officers,
      ),
    [selectedThemeId, selectedThemeSummary?.name, library, themeTextConfig, themeFactions],
  );
  const selectedThemeName = selectedThemeSummary?.name ?? selectedThemeId;
  const isServerAtlasReady = Boolean(selectedThemeSummary?.hasBakedAtlas && selectedThemeSummary?.atlasUpToDate);

  const saveBakeSettingsToTheme = async () => {
    setBakeSaveBusy(true);
    setServerError('');
    if (bakeAutoSaveTimerRef.current !== null) {
      window.clearTimeout(bakeAutoSaveTimerRef.current);
      bakeAutoSaveTimerRef.current = null;
    }
    pendingBakePayloadRef.current = null;
    try {
      const normalized = normalizeVoxelBakeSettings(bakeSettings);
      const normalizedPt = normalizeVoxelPTBakeSettings(ptSettings);
      const normalizedPalette = normalizeThemeTerrainPalette(themeTerrainPalette);
      const saved = await saveServerVoxelThemeBakeSettings(selectedThemeId, normalized, {
        ptBakeSettings: normalizedPt,
        ...(themeUiTheme ? { uiTheme: themeUiTheme } : {}),
        terrainPalette: normalizedPalette,
        fallbackTextConfig: themeTextConfig,
      });
      if (saved.usedTextFallback) {
        setThemeTextConfig((prev) => ({ ...prev, bakeSettings: normalized, ptBakeSettings: normalizedPt }));
      }
      writeLocalThemeTerrainPalette(selectedThemeId, normalizedPalette);
      setBakeSettings(normalized);
      setPTSettings(normalizedPt);
      setThemeTerrainPalette(normalizedPalette);
      setThemeSaveSnapshot({
        bakeSettings: normalized,
        ptSettings: normalizedPt,
        uiTheme: themeUiTheme,
        terrainPalette: normalizedPalette,
      });
      pushSystem(
        `${L('Semua setting Global Bake, PT, Palet Tanah & Warna UI disimpan ke tema', 'All Global Bake, PT, Terrain Palette & UI Color settings saved to theme')} "${selectedThemeName}" (${selectedThemeId}).`,
      );
      soundFX.playHorn();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setBakeSaveBusy(false);
    }
  };

  /** Apply current Lighting & Bake settings (bakeSettings + ptBakeSettings) to ALL server themes. */
  const saveLightingBakeToAllThemes = async () => {
    const targets = themes.map((t) => t.id).filter(Boolean);
    if (targets.length === 0) return;
    setBakeSaveBusy(true);
    setServerError('');
    if (bakeAutoSaveTimerRef.current !== null) {
      window.clearTimeout(bakeAutoSaveTimerRef.current);
      bakeAutoSaveTimerRef.current = null;
    }
    pendingBakePayloadRef.current = null;
    try {
      const normalized = normalizeVoxelBakeSettings(bakeSettings);
      const normalizedPt = normalizeVoxelPTBakeSettings(ptSettings);
      // Override frame per klip (`clipFrames`) milik tema lain dipertahankan —
      // hanya tema terpilih yang membawa override-nya sendiri.
      const baseBake: VoxelBakeSettings = { ...normalized };
      delete baseBake.clipFrames;
      let okCount = 0;
      for (const tid of targets) {
        let targetBake: VoxelBakeSettings = tid === selectedThemeId ? normalized : baseBake;
        if (tid !== selectedThemeId) {
          let existingClip: VoxelBakeSettings['clipFrames'];
          try {
            const data = await fetchServerVoxelTheme(tid);
            existingClip = normalizeVoxelBakeSettings(data.bakeSettings ?? data.textConfig?.bakeSettings).clipFrames;
          } catch {
            // Gagal baca tema: lewati supaya override frame tema itu tidak terhapus.
            continue;
          }
          if (existingClip) targetBake = { ...baseBake, clipFrames: existingClip };
        }
        await saveServerVoxelThemeBakeSettings(tid, targetBake, {
          ptBakeSettings: normalizedPt,
        });
        writeLocalThemeBakeSettings(tid, targetBake);
        writeLocalThemePTSettings(tid, normalizedPt);
        okCount += 1;
      }
      setBakeSettings(normalized);
      setPTSettings(normalizedPt);
      setThemeSaveSnapshot({
        bakeSettings: normalized,
        ptSettings: normalizedPt,
        uiTheme: themeUiTheme,
        terrainPalette: normalizeThemeTerrainPalette(themeTerrainPalette),
      });
      pushSystem(
        `${L('Setting Lighting & Bake berhasil diterapkan ke', 'Lighting & Bake settings applied to')} ${okCount} ${L('tema (palet tanah, warna UI & override frame tiap tema tetap terjaga).', 'themes (each theme keeps its own terrain palette, UI colors & frame overrides).')}`,
      );
      soundFX.playHorn();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setBakeSaveBusy(false);
    }
  };

  /** Bake ALL 36 game assets (selected theme overrides + defaults) into ONE 4096x4096 1:1 voxel atlas & publish to server! */
  const [exportingAtlas, setExportingAtlas] = useState(false);
  /** Registry id yang sedang di-single-bake (tombol ⟳ per baris aset). */
  const [singleBakeId, setSingleBakeId] = useState<string | null>(null);
  const bakeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      bakeAbortRef.current?.abort();
    };
  }, []);

  const stopAtlasBake = () => {
    if (!bakeAbortRef.current) return;
    soundFX.playClick();
    bakeAbortRef.current.abort();
  };

  const bakeAndPublishServerAtlas = async (alsoDownloadLocal: boolean, fullBake = false) => {
    if (exportingAtlas || singleBakeId) return;
    if (bakeAutoSaveTimerRef.current !== null) {
      window.clearTimeout(bakeAutoSaveTimerRef.current);
      bakeAutoSaveTimerRef.current = null;
    }
    pendingBakePayloadRef.current = null;
    const ctrl = new AbortController();
    bakeAbortRef.current = ctrl;
    setExportingAtlas(true);
    setServerError('');
    setAtlasBakeStatus(`0/${VOXEL_ASSET_REGISTRY.length}`);
    try {
      const normalizedBake = normalizeVoxelBakeSettings(bakeSettings);
      const normalizedPt = normalizeVoxelPTBakeSettings(ptSettings);
      const normalizedPalette = normalizeThemeTerrainPalette(themeTerrainPalette);
      let syncUpdatedAt: number | undefined;
      try {
        const savedMeta = await saveServerVoxelThemeBakeSettings(selectedThemeId, normalizedBake, {
          ptBakeSettings: normalizedPt,
          ...(themeUiTheme ? { uiTheme: themeUiTheme } : {}),
          terrainPalette: normalizedPalette,
          fallbackTextConfig: themeTextConfig,
        });
        syncUpdatedAt = savedMeta.updatedAt;
        if (savedMeta.usedTextFallback) {
          setThemeTextConfig((prev) => ({ ...prev, bakeSettings: normalizedBake, ptBakeSettings: normalizedPt }));
        }
        writeLocalThemeTerrainPalette(selectedThemeId, normalizedPalette);
        setThemeSaveSnapshot({
          bakeSettings: normalizedBake,
          ptSettings: normalizedPt,
          uiTheme: themeUiTheme,
          terrainPalette: normalizedPalette,
        });
      } catch (err) {
        console.warn('[bake] gagal menyimpan bakeSettings sebelum bake atlas:', err);
      }
      if (ctrl.signal.aborted) {
        throw new DOMException('Atlas bake dibatalkan.', 'AbortError');
      }
      const { canvas, manifest, shadowCanvas: bakedShadowCanvas, stats, sheetKeys } = await bakeDefaultThemeAtlas(
        1.0,
        library,
        (done, total, id) => {
          setAtlasBakeStatus(`${done}/${total} · ${id}`);
        },
        normalizedBake,
        syncUpdatedAt,
        {
          fullBake,
          cacheScope: selectedThemeId,
          ptSettings,
          terrainPalette: normalizedPalette,
          signal: ctrl.signal,
          // Incremental bake: tanya dulu — hanya aset cache-miss yang dibake.
          confirmIncremental: ({ toBake, cachedCount, total }) => {
            const list = toBake.length
              ? toBake.slice(0, 10).join(', ') + (toBake.length > 10 ? `, … +${toBake.length - 10} lagi` : '')
              : L('(semua aset masih valid di cache)', '(every asset is still cache-valid)');
            // Cache sheet itu per-browser (IndexedDB), tidak ikut ke server —
            // bake di PC lain tidak mengisi cache PC ini.
            const emptyNote =
              cachedCount === 0 && total > 0
                ? `\n\n${L(
                    'Catatan: cache bake di PC/browser ini kosong atau beda kunci (cache bake tidak ikut ke server). Bake ini = full bake di mesin ini, sekali saja — setelah ini inkremental jalan normal.',
                    'Note: this PC/browser has an empty (or stale-keyed) bake cache — the sheet cache is local, not synced via the server. This run = a one-time full bake on this machine; incremental works normally afterwards.',
                  )}`
                : '';
            return window.confirm(
              L(
                `Bake inkremental: ${toBake.length} dari ${total} aset akan dibake, ${cachedCount} dilewati (cache).\n\nAset yang dibake:\n${list}${emptyNote}\n\nLanjutkan bake?`,
                `Incremental bake: ${toBake.length} of ${total} assets will be baked, ${cachedCount} skipped (cached).\n\nAssets to bake:\n${list}${emptyNote}\n\nContinue baking?`,
              ),
            );
          },
        },
      );
      if (ctrl.signal.aborted) {
        throw new DOMException('Atlas bake dibatalkan.', 'AbortError');
      }
      const nextBaseline = fullBake || !lightingBaseline
        ? writeLightingBaseline(selectedThemeId, normalizedBake)
        : lightingBaseline;
      setLightingBaseline(nextBaseline);
      const webpDataUrl = canvas.toDataURL('image/webp', 0.9);
      const shadowWebpDataUrl = bakedShadowCanvas ? bakedShadowCanvas.toDataURL('image/webp', 0.9) : undefined;
      if (alsoDownloadLocal) {
        download(webpDataUrl, `${selectedThemeId}-atlas.webp`);
        if (shadowWebpDataUrl) download(shadowWebpDataUrl, `${selectedThemeId}-shadow.webp`);
        downloadText(JSON.stringify(manifest, null, 2), `${selectedThemeId}-atlas.json`);
      } else {
        await saveServerVoxelThemeAtlas(selectedThemeId, {
          manifest,
          webpDataUrl,
          ...(shadowWebpDataUrl ? { shadowWebpDataUrl } : {}),
          activate: true,
        });
        await refreshServerThemes(selectedThemeId);
      }
      // Prune sheet cache yatim: kunci lama dari frame count / ppv / lighting
      // beda tidak dipakai lagi — IndexedDB tetap pas dengan bake terakhir.
      void pruneBakeSheets(selectedThemeId, sheetKeys).catch(() => {});
      const totalBreached = VOXEL_ASSET_REGISTRY.filter(
        (d) => d.gameSlot.kind === 'structure' || d.id === 'siege.heavy_artillery' || d.id === 'siege.direct_artillery',
      ).length;
      pushSystem(
        alsoDownloadLocal
          ? L(`Atlas 4096×4096 (ppv=${manifest.ppv}, semua aset & versi hancur) diunduh (WebP+JSON). ${stats.baked} dibake, ${stats.cached} dari cache.`, `4096×4096 atlas (ppv=${manifest.ppv}, all assets + breached ruins) downloaded (WebP+JSON). ${stats.baked} baked, ${stats.cached} from cache.`)
          : `${L('Atlas 4096×4096 dibake ke server & diaktifkan untuk tema', '4096×4096 atlas baked to server & activated for theme')} "${selectedThemeName}" (${selectedThemeId}, ppv=${manifest.ppv}, ${manifest.registryIds.length}/${VOXEL_ASSET_REGISTRY.length} ${L('aset', 'assets')} + ${totalBreached} ${L('reruntuhan', 'breached ruins')}, ${stats.baked} ${L('dibake', 'baked')} / ${stats.cached} ${L('cache', 'cached')}).`,
      );
      soundFX.playHorn();
    } catch (err) {
      if (ctrl.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        pushSystem(
          L(
            'Bake atlas dihentikan. Anda bisa ubah setting terlebih dahulu lalu bake ulang.',
            'Atlas bake stopped. You can adjust settings and bake again anytime.',
          ),
        );
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        setServerError(`${L('Bake atlas gagal', 'Atlas bake failed')}: ${msg}`);
        pushSystem(`${L('Bake atlas gagal', 'Atlas bake failed')}: ${msg}`, true);
      }
    } finally {
      if (bakeAbortRef.current === ctrl) {
        bakeAbortRef.current = null;
      }
      setExportingAtlas(false);
      setAtlasBakeStatus('');
    }
  };

  /**
   * Single-asset bake: bake ulang HANYA satu aset lalu sisipkan hasilnya ke
   * atlas server yang sudah ada (aset lain disalin apa adanya dari atlas lama,
   * tidak di-bake ulang). Wajib sudah ada atlas (Full Bake sekali dulu).
   */
  const bakeSingleAssetToServer = async (registryId: string) => {
    if (exportingAtlas || singleBakeId) return;
    if (bakeAutoSaveTimerRef.current !== null) {
      window.clearTimeout(bakeAutoSaveTimerRef.current);
      bakeAutoSaveTimerRef.current = null;
    }
    pendingBakePayloadRef.current = null;
    const ctrl = new AbortController();
    bakeAbortRef.current = ctrl;
    setSingleBakeId(registryId);
    setServerError('');
    setAtlasBakeStatus(`0/1 · ${registryId}`);
    try {
      const normalizedBake = normalizeVoxelBakeSettings(bakeSettings);
      const normalizedPt = normalizeVoxelPTBakeSettings(ptSettings);
      const normalizedPalette = normalizeThemeTerrainPalette(themeTerrainPalette);
      let syncUpdatedAt: number | undefined;
      try {
        const savedMeta = await saveServerVoxelThemeBakeSettings(selectedThemeId, normalizedBake, {
          ptBakeSettings: normalizedPt,
          ...(themeUiTheme ? { uiTheme: themeUiTheme } : {}),
          terrainPalette: normalizedPalette,
          fallbackTextConfig: themeTextConfig,
        });
        syncUpdatedAt = savedMeta.updatedAt;
        if (savedMeta.usedTextFallback) {
          setThemeTextConfig((prev) => ({ ...prev, bakeSettings: normalizedBake, ptBakeSettings: normalizedPt }));
        }
        writeLocalThemeTerrainPalette(selectedThemeId, normalizedPalette);
        setThemeSaveSnapshot({
          bakeSettings: normalizedBake,
          ptSettings: normalizedPt,
          uiTheme: themeUiTheme,
          terrainPalette: normalizedPalette,
        });
      } catch (err) {
        console.warn('[bake] gagal menyimpan bakeSettings sebelum single bake:', err);
      }
      if (ctrl.signal.aborted) throw new DOMException('Bake aset dibatalkan.', 'AbortError');
      const enc = encodeURIComponent(selectedThemeId);
      const [webpRes, jsonRes] = await Promise.all([
        fetch(`/api/voxel-themes/${enc}/atlas.webp`),
        fetch(`/api/voxel-themes/${enc}/atlas.json`),
      ]);
      const imageRes = webpRes.ok ? webpRes : await fetch(`/api/voxel-themes/${enc}/atlas.png`);
      if (!imageRes.ok || !jsonRes.ok) {
        throw new Error(
          L(
            'Atlas server belum ada untuk tema ini — jalankan Full Bake dulu sekali, lalu single bake bisa dipakai.',
            'No server atlas for this theme yet — run Full Bake once first; single bake works after that.',
          ),
        );
      }
      const baseManifest = (await jsonRes.json()) as ThemeAtlasManifest;
      const atlasSize = typeof baseManifest.size === 'number' && baseManifest.size >= 512 ? baseManifest.size : 4096;
      const baseCanvas = await loadAtlasCanvasFromBlob(await imageRes.blob(), atlasSize);
      // Shadow atlas lama (opsional; tema lama tanpa shadow.webp tetap fallback ke atlas warna).
      let baseShadowCanvas: HTMLCanvasElement | null = null;
      if (baseManifest.shadowImage) {
        try {
          const shadowRes = await fetch(`/api/voxel-themes/${enc}/shadow.webp`);
          if (shadowRes.ok) baseShadowCanvas = await loadImageCanvasFromBlob(await shadowRes.blob());
        } catch {
          baseShadowCanvas = null;
        }
      }
      if (ctrl.signal.aborted) throw new DOMException('Bake aset dibatalkan.', 'AbortError');
      // Aset yang sedang tampil di preview (current) dipakai kalau baris yang
      // di-bake = slot preview — sama dengan preview WYSIWYG. Tanpa ini edit yang
      // belum di-Apply ke Tema diabaikan dan atlas keluar identik (tidak berubah).
      const useCurrentForThisAsset = canonicalSelectedSlot === registryId;
      const existingEntry = library.find(
        (e) => (resolveRegistryId(e.registryId) ?? e.registryId) === registryId,
      );
      const singleOverrides = useCurrentForThisAsset
        ? [
            ...library.filter((e) => (resolveRegistryId(e.registryId) ?? e.registryId) !== registryId),
            {
              ...(existingEntry ?? {
                id: `${selectedThemeId}_${registryId}`,
                at: Date.now(),
                assetKind: 'prop' as const,
              }),
              registryId,
              name: current.name ?? existingEntry?.name ?? registryId,
              character: current,
              themeId: selectedThemeId,
            },
          ]
        : library;
      console.info(
        `[bake-single] mulai: theme=${selectedThemeId} aset=${registryId} sumber=${useCurrentForThisAsset ? 'preview/current' : 'library(theme)'} baseRects=${Object.keys(baseManifest.rects ?? {}).length} baseAssetsUpdatedAt=${baseManifest.assetsUpdatedAt ?? '-'} baseEntriesHash=${baseManifest.entriesHash ?? '-'}`,
      );
      setAtlasBakeStatus(`bake · ${registryId}`);
      const single = await bakeDefaultThemeAtlas(
        1.0,
        singleOverrides,
        (done, total, id) => {
          setAtlasBakeStatus(`${done}/${total} · ${id}`);
        },
        normalizedBake,
        syncUpdatedAt,
        {
          fullBake: true,
          cacheScope: selectedThemeId,
          ptSettings,
          terrainPalette: normalizedPalette,
          signal: ctrl.signal,
          onlyRegistryIds: [registryId],
        },
      );
      if (ctrl.signal.aborted) throw new DOMException('Bake aset dibatalkan.', 'AbortError');
      const singleRectKeys = Object.keys(single.manifest.rects ?? {});
      console.info(
        `[bake-single] hasil bake aset: rects=${singleRectKeys.length} stats=${JSON.stringify(single.stats)} key=${JSON.stringify(singleRectKeys.slice(0, 12))}`,
      );
      const merged = mergeSingleAssetAtlas({
        baseManifest,
        baseCanvas,
        baseShadowCanvas,
        single: { canvas: single.canvas, shadowCanvas: single.shadowCanvas, manifest: single.manifest },
        registryId,
      });
      console.info(
        `[bake-single] merge: replaced=${merged.replaced} added=${merged.added} totalRects=${Object.keys(merged.manifest.rects ?? {}).length} shadowAtlas=${merged.shadowCanvas ? `${merged.shadowCanvas.width}x${merged.shadowCanvas.height}` : 'none'} themeUpdatedAt=${merged.manifest.themeUpdatedAt ?? '-'} assetsUpdatedAt=${merged.manifest.assetsUpdatedAt ?? '-'}`,
      );
      const webpDataUrl = merged.canvas.toDataURL('image/webp', 0.9);
      const shadowWebpDataUrl = merged.shadowCanvas ? merged.shadowCanvas.toDataURL('image/webp', 0.9) : undefined;
      const savedAtlas = await saveServerVoxelThemeAtlas(selectedThemeId, {
        manifest: merged.manifest,
        webpDataUrl,
        ...(shadowWebpDataUrl ? { shadowWebpDataUrl } : {}),
        activate: activeThemeId === selectedThemeId,
      });
      console.info(
        `[bake-single] PUT atlas ok: theme=${selectedThemeId} bytes=${savedAtlas.bytes} webpLen=${webpDataUrl.length}`,
      );
      await refreshServerThemes(selectedThemeId);
      try {
        const verifyRes = await fetch(`/api/voxel-themes/${enc}/atlas.json`, { cache: 'no-store' });
        const verifyMan = verifyRes.ok ? ((await verifyRes.json()) as ThemeAtlasManifest) : null;
        const vRects = verifyMan?.rects ?? {};
        const verifyDef = VOXEL_REGISTRY_BY_ID[registryId];
        const verifySlot = verifyDef?.gameSlot;
        const sampleKey =
          verifySlot && verifySlot.kind === 'tree'
            ? (verifySlot.variant >= 4 ? `tree_hi${verifySlot.variant}_0` : `tree_${verifySlot.variant}_0`)
            : Object.keys(vRects).find((k) => k.startsWith('tree_')) ?? '';
        console.info(
          `[bake-single] verifikasi atlas server: ok=${verifyRes.ok} rects=${Object.keys(vRects).length} assetsUpdatedAt=${(verifyMan as unknown as { assetsUpdatedAt?: number })?.assetsUpdatedAt ?? '-'} entriesHash=${(verifyMan as unknown as { entriesHash?: string })?.entriesHash ?? '-'} sample=${sampleKey}:${JSON.stringify(vRects[sampleKey] ?? null)}`,
        );
      } catch (err) {
        console.warn('[bake-single] verifikasi atlas gagal:', err);
      }
      pushSystem(
        `${L('Bake 1 aset selesai', 'Single-asset bake done')}: ${registryId} → ${L('atlas tema', 'theme atlas')} "${selectedThemeName}" (${merged.added} ${L('rect baru', 'new rects')}, ${merged.replaced} ${L('rect lama diganti', 'old rects replaced')}, ${L('total', 'total')} ${Object.keys(merged.manifest.rects).length} rect, ${single.stats.baked} ${L('sheet dibake', 'sheets baked')}).`,
      );
      soundFX.playHorn();
    } catch (err) {
      if (ctrl.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        pushSystem(L('Single bake aset dihentikan.', 'Single-asset bake stopped.'));
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        setServerError(`${L('Bake 1 aset gagal', 'Single-asset bake failed')}: ${msg}`);
        pushSystem(`${L('Bake 1 aset gagal', 'Single-asset bake failed')}: ${msg}`, true);
      }
    } finally {
      if (bakeAbortRef.current === ctrl) {
        bakeAbortRef.current = null;
      }
      setSingleBakeId(null);
      setAtlasBakeStatus('');
    }
  };

  const downloadBakedOrBakeAtlas = async () => {
    if (exportingAtlas) return;
    if (isServerAtlasReady) {
      try {
        const enc = encodeURIComponent(selectedThemeId);
        const [webpRes, jsonRes] = await Promise.all([
          fetch(`/api/voxel-themes/${enc}/atlas.webp`),
          fetch(`/api/voxel-themes/${enc}/atlas.json`),
        ]);
        const imageRes = webpRes.ok ? webpRes : await fetch(`/api/voxel-themes/${enc}/atlas.png`);
        const imageExt = webpRes.ok ? 'webp' : 'png';
        if (imageRes.ok && jsonRes.ok) {
          const [imgBlob, jsonText] = await Promise.all([imageRes.blob(), jsonRes.text()]);
          const imgUrl = URL.createObjectURL(imgBlob);
          download(imgUrl, `${selectedThemeId}-atlas.${imageExt}`);
          setTimeout(() => URL.revokeObjectURL(imgUrl), 4000);
          downloadText(jsonText, `${selectedThemeId}-atlas.json`);
          const shadowRes = await fetch(`/api/voxel-themes/${enc}/shadow.webp`).catch(() => null);
          if (shadowRes && shadowRes.ok) {
            const shadowUrl = URL.createObjectURL(await shadowRes.blob());
            download(shadowUrl, `${selectedThemeId}-shadow.webp`);
            setTimeout(() => URL.revokeObjectURL(shadowUrl), 4000);
          }
          pushSystem(
            `${L('Atlas server sudah tersedia — langsung diunduh', 'Server atlas is already baked — downloaded directly')} (${selectedThemeId}-atlas.${imageExt}/.json${shadowRes && shadowRes.ok ? ` + -shadow.webp` : ''}).`,
          );
          soundFX.playClick();
          return;
        }
      } catch (err) {
        console.warn('[atlas] direct download failed, falling back to bake:', err);
      }
    }
    await bakeAndPublishServerAtlas(true);
  };

  const duration = activeClip?.duration ?? 1;
  const scrubMax = duration;
  const checkerStyle: React.CSSProperties = previewBg === 'checker'
    ? { backgroundImage: 'conic-gradient(#3a2c1e 25%, #241a11 0 50%, #3a2c1e 0 75%, #241a11 0)', backgroundSize: '24px 24px' }
    : previewBg === 'terrain'
      // Ryan 19 Des: latar digambar kanvas TerrainBakePreview; warna dasar hangat
      // hanya untuk area tepi saat scroll.
      ? { background: '#1a150e' }
      : { background: previewBg === 'dark' ? '#14100b' : '#e8dcc3' };

  return (
    <div className="w-full h-full flex flex-col bg-[var(--ui-bg)] text-[var(--ui-text)]">
      {/* Header: User chooses Theme at the very top first, then switches tabs */}
      <header className="flex items-center justify-between gap-2.5 border-b border-[var(--ui-border)] bg-[var(--ui-panel-deep)] px-3.5 py-2 shrink-0 flex-wrap">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => {
              soundFX.playClick();
              void flushPendingBakeSave().finally(() => onBack());
            }}
            className="imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{L('Kembali', 'Back')}</span>
          </button>
          <span className="w-8 h-8 flex items-center justify-center rounded-sm bg-[#78261E] border border-[#E6BA64] text-[#F5DFAD]">
            <Box className="w-4 h-4" />
          </span>
          <div>
            <h1 className="font-display text-sm font-bold text-[#F5DFAD] leading-tight">
              {L('Tema & Template Studio', 'Theme & Fortress Studio')}
            </h1>
            <p className="text-[10px] text-[#B6A489] leading-tight">
              {L('Pilih tema di atas lalu kelola aset, audio, aktor & template benteng', 'Pick theme first above, then edit assets, audio, actors & fortress templates')}
            </p>
          </div>
        </div>

        {/* 1. Pilih Tema Paling Atas */}
        <div className="flex items-center gap-1.5 flex-wrap bg-[#251A10] border border-[#6E512E] rounded-sm px-2.5 py-1">
          <FolderOpen className="w-3.5 h-3.5 text-[#D4A13E] shrink-0" />
          <span className="text-[11px] font-bold text-[#E6BA64] shrink-0">
            {L('Pilih Tema:', 'Theme:')}
          </span>
          <select
            value={selectedThemeId}
            disabled={themeBusy}
            onChange={(e) => void loadThemeEntries(e.target.value)}
            className="imperial-inset px-2 py-1 text-xs rounded-sm text-[#F5DFAD] min-w-[190px] max-w-[270px]"
          >
            {themes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.id === 'default' && t.entryCount === 0 ? 'builtin' : `${t.entryCount} aset`})
                {t.id === activeThemeId ? ' ★' : ''}
              </option>
            ))}
          </select>
          <button
            onClick={() => void activateSelectedTheme()}
            disabled={themeBusy || selectedThemeId === activeThemeId}
            className="imperial-btn-primary px-2.5 py-1 text-[11px] rounded-sm flex items-center gap-1 disabled:opacity-40"
          >
            <Check className="w-3 h-3" />
            <span>{selectedThemeId === activeThemeId ? L('Aktif', 'Active') : L('Aktifkan', 'Activate')}</span>
          </button>
          <button
            onClick={() => void refreshServerThemes(selectedThemeId)}
            disabled={themeBusy}
            className="imperial-btn px-1.5 py-1 text-xs rounded-sm flex items-center"
            title={L('Muat ulang daftar tema dari server', 'Reload themes from server')}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${themeBusy ? 'animate-spin' : ''}`} />
          </button>
          {isServerAtlasReady ? (
            <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-[#1D3520] border border-[#54C77B]/60 text-[#CFFFD8] font-bold">
              ✓ {L('Atlas Siap', 'Atlas Ready')}
            </span>
          ) : (
            <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-[#3A2714] border border-[#E6BA64]/60 text-[#F5DFAD]">
              ⚠ {L('Belum Bake', 'Not Baked')}
            </span>
          )}
        </div>

        {/* 2. Multi-tab Switcher & Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-[#140D07] p-0.5 rounded-sm border border-[#594126]">
            <button
              type="button"
              onClick={() => { soundFX.playClick(); setStudioTab('assets'); }}
              className={`px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5 transition-colors ${
                studioTab === 'assets'
                  ? 'bg-[#8F591E] text-[#FFF3D6] font-bold'
                  : 'text-[#B6A489] hover:text-[#F5DFAD]'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>{L('Aset, Audio & Aktor', 'Assets, Audio & Actors')}</span>
            </button>
            <button
              type="button"
              onClick={() => { soundFX.playClick(); setStudioTab('fortress'); }}
              className={`px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5 transition-colors ${
                studioTab === 'fortress'
                  ? 'bg-[#8F591E] text-[#FFF3D6] font-bold'
                  : 'text-[#B6A489] hover:text-[#F5DFAD]'
              }`}
            >
              <Castle className="w-3.5 h-3.5" />
              <span>{L('Template Benteng', 'Fortress Templates')}</span>
            </button>
          </div>
          {studioTab === 'assets' && (
            <button onClick={() => setShowSettings((s) => !s)} className={`px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 ${showSettings ? 'imperial-btn-primary' : 'imperial-btn'}`}>
              <Settings2 className="w-3.5 h-3.5" />
              <span>{L('LLM API', 'LLM API')}</span>
            </button>
          )}
          {studioTab === 'assets' && (
            <button
              type="button"
              onClick={() => { soundFX.playClick(); setChatHidden((v) => !v); }}
              className={`px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 ${chatHidden ? 'imperial-btn' : 'imperial-btn-primary'}`}
              title={chatHidden ? L('Tampilkan panel chat', 'Show chat panel') : L('Sembunyikan panel chat', 'Hide chat panel')}
            >
              {chatHidden ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
              <span>{chatHidden ? L('Tampilkan Chat', 'Show Chat') : L('Sembunyikan Chat', 'Hide Chat')}</span>
            </button>
          )}
          <a
            href="/battleforge.html"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => soundFX.playClick()}
            className="imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5"
            title={L('Buka Battleforge (Editor Rig & Animasi V4)', 'Open Battleforge (V4 Rig & Animation Editor)')}
          >
            <Wand2 className="w-3.5 h-3.5 text-[#D4A13E]" />
            <span>Battleforge</span>
          </a>
        </div>
      </header>

      {/* LLM settings */}
      {studioTab === 'assets' && showSettings && (
        <section className="border-b border-[#594126] bg-[#20170f] px-4 py-3 shrink-0">
          <div className="grid md:grid-cols-12 gap-3 items-end max-w-6xl">
            <div className="md:col-span-2">
              <label className="text-[11px] font-bold text-[#D6C5AA] block mb-1">Preset</label>
              <select
                value={presetId}
                onChange={(e) => {
                  const p = LLM_PRESETS.find((x) => x.id === e.target.value);
                  setPresetId(e.target.value);
                  if (p) setSettings((s) => ({ ...s, baseUrl: p.baseUrl, model: p.model || s.model }));
                }}
                className="w-full imperial-inset px-2 py-1.5 text-xs rounded-sm text-[#F5DFAD]"
              >
                {LLM_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                <option value="custom">{L('Custom', 'Custom')}</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="text-[11px] font-bold text-[#D6C5AA] block mb-1">{L('Base URL (OpenAI-compatible)', 'Base URL (OpenAI-compatible)')}</label>
              <input value={settings.baseUrl} onChange={(e) => setSettings((s) => ({ ...s, baseUrl: e.target.value }))} placeholder="https://api.openai.com/v1" className="w-full imperial-inset px-2.5 py-1.5 text-xs font-mono-num rounded-sm" />
            </div>
            <div className="md:col-span-3">
              <label className="text-[11px] font-bold text-[#D6C5AA] block mb-1">API Key <span className="text-[#8F7C62] font-normal">({L('hanya di browser ini', 'this browser only')})</span></label>
              <div className="flex gap-1">
                <input type={showKey ? 'text' : 'password'} value={settings.apiKey} onChange={(e) => setSettings((s) => ({ ...s, apiKey: e.target.value }))} placeholder="sk-…" className="flex-1 imperial-inset px-2.5 py-1.5 text-xs font-mono-num rounded-sm min-w-0" />
                <button onClick={() => setShowKey((v) => !v)} className="imperial-btn px-2 rounded-sm" title={showKey ? 'Hide' : 'Show'}>
                  {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="text-[11px] font-bold text-[#D6C5AA] block mb-1">Model</label>
              <input value={settings.model} onChange={(e) => setSettings((s) => ({ ...s, model: e.target.value }))} placeholder="gpt-4o-mini" list="voxel-models" className="w-full imperial-inset px-2.5 py-1.5 text-xs font-mono-num rounded-sm" />
              <datalist id="voxel-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
            </div>
            <div className="md:col-span-1">
              <label className="text-[11px] font-bold text-[#D6C5AA] block mb-1">Temp</label>
              <input type="number" min={0} max={1.5} step={0.1} value={settings.temperature} onChange={(e) => setSettings((s) => ({ ...s, temperature: Number(e.target.value) }))} className="w-full imperial-inset px-2 py-1.5 text-xs font-mono-num rounded-sm" />
            </div>
            <div className="md:col-span-1">
              <button onClick={() => void testConnection()} disabled={testing} className="imperial-btn-primary w-full px-2 py-1.5 text-xs rounded-sm flex items-center justify-center gap-1">
                <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                {testing ? '…' : L('Tes', 'Test')}
              </button>
            </div>
          </div>
          <p className="text-[10px] text-[#8F7C62] mt-2">
            {L('Endpoint: POST {BaseURL}/chat/completions via proxy dev-server /api/voxel-llm (hindari CORS provider). Key hanya transit proxy lokal lalu ke provider kamu, tidak disimpan server. Fallback direct jika proxy tidak ada.', 'Endpoint: POST {BaseURL}/chat/completions via local dev-server proxy /api/voxel-llm (avoids provider CORS). Key only transits the local proxy to your provider, never stored server-side. Direct fallback if no proxy.')}
          </p>
        </section>
      )}

      {studioTab === 'fortress' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <FortressEditorView
            embedded
            lang={lang}
            voxelThemeId={selectedThemeId}
            onTestBattle={(editedMap) => {
              onThemeChanged?.(selectedThemeId);
              onTestBattle?.(editedMap);
            }}
            onBack={onBack}
          />
        </div>
      ) : (
      /* Body: 3-column layout (Left: Chat Agent | Center: Preview + Bake | Right: Theme & Asset List) */
      <div
        ref={studioGridRef}
        className="flex-1 min-h-0 grid studio-grid"
        data-chat={chatHidden ? 'hidden' : 'shown'}
        style={{ '--studio-chat-w': `${chatWidth}px` } as React.CSSProperties}
      >
        {/* Center (order-2 on desktop): preview first, then collapsible settings */}
        <div className="lg:order-2 min-w-0 overflow-y-auto p-2 flex flex-col gap-1.5 min-h-0">
          {/* Compact Global Lighting & Ruin Tuning */}
          <section className="order-2 imperial-panel p-2 rounded-sm space-y-1.5 text-[10px]">
            <div className="flex items-center justify-between gap-1.5 flex-wrap pb-1.5 border-b border-[var(--ui-border)]/50">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-display text-[11px] font-bold text-[#F5DFAD] flex items-center gap-1">
                  <Settings2 className="w-3.5 h-3.5 text-[#D4A13E]" />
                  {L('Global Setting', 'Global Settings')}
                </span>
                <div className="flex items-center gap-0.5 rounded-sm bg-[var(--ui-inset)] p-0.5 border border-[var(--ui-border)]">
                  <button
                    type="button"
                    onClick={() => { setSettingTab('lighting'); setSettingsCollapsed(false); }}
                    className={`px-2 py-0.5 text-[10px] rounded-sm ${settingTab === 'lighting' ? 'imperial-btn-primary font-bold' : 'text-[#B6A489] hover:text-[#F5DFAD]'}`}
                  >
                    {L('Lighting & Bake', 'Lighting & Bake')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSettingTab('ruin');
                      setSettingsCollapsed(false);
                      if (!supportsBreachedPreview) {
                        loadRegistryPreset('structure.command_hq');
                      }
                      setPreviewDamageState('breached');
                    }}
                    className={`px-2 py-0.5 text-[10px] rounded-sm ${settingTab === 'ruin' ? 'bg-[#8F2D22] border border-[#E87A6B]/60 text-[#FFE8E4] font-bold' : 'text-[#D89A8E] hover:text-[#FFE0D8]'}`}
                  >
                    {L('Tuning Hancur', 'Ruins Tuning')}
                  </button>
                  <button
                    type="button"
                  onClick={() => {
                    setSettingTab('palette');
                    setSettingsCollapsed(false);
                    // Ryan 19 Des: tab Palet Tanah otomatis pakai latar Terrain (zoom 200%)
                    setPreviewBg('terrain');
                    setPreviewZoomPct(200);
                  }}
                    className={`px-2 py-0.5 text-[10px] rounded-sm flex items-center gap-1 ${settingTab === 'palette' ? 'imperial-btn-primary font-bold' : 'text-[#B6A489] hover:text-[#F5DFAD]'}`}
                  >
                    <Palette className="w-3 h-3" />
                    <span>{L('Palet Tanah', 'Terrain Palette')}</span>
                    {themePaletteDirty && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#F5C56B] animate-pulse" aria-label={L('Belum disimpan', 'Unsaved')} />
                    )}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => { soundFX.playClick(); setSettingsCollapsed((v) => !v); }}
                  className="imperial-btn px-1.5 py-0.5 text-[10px] rounded-sm flex items-center gap-1"
                  title={settingsCollapsed ? L('Tampilkan pengaturan', 'Show settings') : L('Sembunyikan pengaturan', 'Hide settings')}
                >
                  {settingsCollapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                  <span>{settingsCollapsed ? L('Buka', 'Open') : L('Tutup', 'Close')}</span>
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const def = { ...DEFAULT_VOXEL_BAKE_SETTINGS };
                    const ptDef = { ...DEFAULT_VOXEL_PT_BAKE_SETTINGS };
                    setBakeSettings(def);
                    writeLocalThemeBakeSettings(selectedThemeId, def);
                    setPTSettings(ptDef);
                    writeLocalThemePTSettings(selectedThemeId, ptDef);
                    writePTBakeSettings(ptDef);
                    scheduleBakeAutoSave(selectedThemeId, def, ptDef, themeUiTheme, themeTextConfig);
                    markAutoSavedSettings(def, ptDef, themeUiTheme);
                  }}
                  className="imperial-btn px-1.5 py-0.5 text-[10px] rounded-sm"
                >
                  {L('Reset', 'Reset')}
                </button>
                <button
                  type="button"
                  onClick={() => void saveBakeSettingsToTheme()}
                  disabled={bakeSaveBusy || themeBusy}
                  className={`imperial-btn-primary px-2 py-0.5 text-[10px] rounded-sm flex items-center gap-1 disabled:opacity-50 font-bold transition-shadow ${themeSaveDirty ? 'animate-pulse ring-2 ring-[#F5C56B]/80 shadow-[0_0_12px_rgba(245,197,107,0.65)]' : ''}`}
                  title={themeSaveDirty ? L('Ada perubahan belum disimpan', 'Unsaved changes') : undefined}
                >
                  <Save className={`w-3 h-3 ${themeSaveDirty ? 'animate-pulse' : ''}`} />
                  <span>{bakeSaveBusy ? L('Simpan…', 'Saving…') : L(`Simpan (${selectedThemeName})`, `Save (${selectedThemeName})`)}</span>
                </button>
                {settingTab === 'lighting' && themes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => void saveLightingBakeToAllThemes()}
                    disabled={bakeSaveBusy || themeBusy}
                    className="imperial-btn px-2 py-0.5 text-[10px] rounded-sm flex items-center gap-1 disabled:opacity-50 font-semibold border-[#59C48A]/70 text-[#9BE6B5] hover:bg-[#1B3324]"
                    title={L(
                      `Terapkan setting Lighting & Bake saat ini ke semua ${themes.length} tema (palet tanah & UI tiap tema tidak diubah)`,
                      `Apply current Lighting & Bake settings to all ${themes.length} themes (terrain palettes & UI colors are preserved)`,
                    )}
                  >
                    <Save className="w-3 h-3" />
                    <span>{L('Simpan ke semua tema', 'Save to all themes')}</span>
                  </button>
                )}
              </div>
            </div>

            {!settingsCollapsed && (<>
            {settingTab === 'palette' ? (
              <div className="border border-[var(--ui-border)] bg-[var(--ui-inset)] rounded-sm p-1.5 space-y-1.5">
                <TerrainPaletteEditor
                  palette={themeTerrainPalette}
                  onChange={updateTerrainPaletteColor}
                  onReset={resetTerrainPalette}
                  lang={lang}
                />
                {/* Ryan 19 Des: kontras variasi tekstur detail tanah — tersimpan di tema */}
                <div className="pt-0.5 space-y-0.5">
                  <div className="flex justify-between text-[#D6C5AA] leading-tight">
                    <span>{L('Variasi Tekstur Detail', 'Texture Detail Variation')}</span>
                    <span className="font-mono-num text-[#E6BA64]">
                      {themeTerrainPalette.detailContrast < 0.35
                        ? L('Lembut', 'Soft')
                        : themeTerrainPalette.detailContrast > 1.65
                          ? L('Kasar', 'Coarse')
                          : `${themeTerrainPalette.detailContrast.toFixed(2)}×`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={themeTerrainPalette.detailContrast}
                    onChange={(e) => updateTerrainPaletteDetail(Number(e.target.value))}
                    className="w-full h-3 accent-[#D4A13E]"
                  />
                  <p className="text-[10px] text-[#B6A489] leading-snug">
                    {L(
                      'Atur kasar/lembutnya noise tekstur tanah. Lihat hasilnya lewat latar "Terrain" di preview bake (ikon gunung).',
                      'Adjust how coarse/soft the ground texture noise is. Check it via the "Terrain" bake-preview backdrop (mountain icon).',
                    )}
                  </p>
                </div>
              </div>
            ) : settingTab === 'lighting' ? (
              <div className="border border-[var(--ui-border)] bg-[var(--ui-inset)] rounded-sm p-1.5 space-y-1">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-2 gap-y-0.5">
                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Matahari', 'Sun')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{bakeSettings.sunIntensity.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={bakeSettings.sunIntensity}
                      onChange={(e) => updateBakeSetting('sunIntensity', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Ambient', 'Ambient')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{bakeSettings.ambientIntensity.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={bakeSettings.ambientIntensity}
                      onChange={(e) => updateBakeSetting('ambientIntensity', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Ray AO', 'AO Rays')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{bakeSettings.aoRays}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={32}
                      step={1}
                      value={bakeSettings.aoRays}
                      onChange={(e) => updateBakeSetting('aoRays', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>Gamma</span>
                      <span className="font-mono-num text-[#E6BA64]">{bakeSettings.gamma.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.2}
                      step={0.05}
                      value={bakeSettings.gamma}
                      onChange={(e) => updateBakeSetting('gamma', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Azimuth', 'Azimuth')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{bakeSettings.sunAzimuth}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={5}
                      value={bakeSettings.sunAzimuth}
                      onChange={(e) => updateBakeSetting('sunAzimuth', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Elevasi', 'Elevation')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{bakeSettings.sunElevation}°</span>
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={85}
                      step={1}
                      value={bakeSettings.sunElevation}
                      onChange={(e) => updateBakeSetting('sunElevation', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Pantulan GI', 'GI Bounces')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{ptSettings.giBounces}</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={1}
                      value={ptSettings.giBounces}
                      onChange={(e) => updatePTSetting('giBounces', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Intensitas GI', 'GI Strength')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{ptSettings.giStrength.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={ptSettings.giStrength}
                      onChange={(e) => updatePTSetting('giStrength', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Kegelapan Bayangan', 'Shadow Darkness')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{ptSettings.shadowDarkness.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={3}
                      step={0.05}
                      value={ptSettings.shadowDarkness}
                      onChange={(e) => updatePTSetting('shadowDarkness', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Pantulan Terrain', 'Terrain Bounce')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{ptSettings.groundBounceStrength}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={ptSettings.groundBounceStrength}
                      onChange={(e) => updatePTSetting('groundBounceStrength', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('MaxDist Ray', 'Ray MaxDist')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{ptSettings.maxDomeDist}</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={64}
                      step={1}
                      value={ptSettings.maxDomeDist}
                      onChange={(e) => updatePTSetting('maxDomeDist', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>Penumbra</span>
                      <span className="font-mono-num text-[#E6BA64]">{ptSettings.sunSoftness.toFixed(3)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.2}
                      step={0.005}
                      value={ptSettings.sunSoftness}
                      onChange={(e) => updatePTSetting('sunSoftness', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block pt-1" title={L('Pilih jalur render & bake untuk tema V4: Normal (ShadowMap cepat), PT (Path Tracing poligon), atau Voxelized PT (lewat jalur voxel teruji dengan Z-buffer & reruntuhan lengkap).', 'Choose render/bake mode for V4 themes: Normal (fast ShadowMap), PT (polygon Path Tracing), or Voxelized PT (proven voxel pipeline with full Z-buffer & ruins).')}>
                    <div className="flex justify-between text-[#D6C5AA] leading-tight mb-0.5">
                      <span>{L('Mode Render V4', 'V4 Render Mode')}</span>
                    </div>
                    <div className="relative flex items-center gap-1.5">
                      <select
                        value={ptSettings.v4RenderMode ?? (ptSettings.v4UsePT ? 'v4_pt' : 'v4_fast')}
                        onChange={(e) => {
                          const mode = e.target.value as 'v4_fast' | 'v4_pt' | 'v4_voxel';
                          const next = normalizeVoxelPTBakeSettings({
                            ...ptSettings,
                            v4RenderMode: mode,
                            v4UsePT: mode === 'v4_pt',
                          });
                          setPTSettings(next);
                          writeLocalThemePTSettings(selectedThemeId, next);
                          writePTBakeSettings(next);
                          scheduleBakeAutoSave(selectedThemeId, bakeSettings, next, themeUiTheme, themeTextConfig);
                          markAutoSavedSettings(bakeSettings, next, themeUiTheme);
                        }}
                        className="flex-1 bg-[#1C1610] text-[#F5DFAD] border border-[#D4A13E]/40 rounded-sm px-2 py-1 text-[11px]"
                      >
                        <option value="v4_fast">{L('V4 Normal (ShadowMap)', 'V4 Normal (ShadowMap)')}</option>
                        <option value="v4_pt">{L('V4 PT (Path Tracing)', 'V4 PT (Path Tracing)')}</option>
                        <option value="v4_voxel">{L('V4 → Voxelized (PT Voxel)', 'V4 → Voxelized (Voxel PT)')}</option>
                      </select>
                      <button
                        onClick={() => setPtBvhPopupOpen(!ptBvhPopupOpen)}
                        title={L('Setting BVH & optimasi V4 PT (port voxelgenerator-v4-bvh)', 'BVH & V4 PT optimization settings (voxelgenerator-v4-bvh port)')}
                        className={`px-1.5 py-1 rounded-sm text-[10px] font-bold border ${ptBvhPopupOpen ? 'bg-[#D4A13E] text-[#1C1610] border-[#D4A13E]' : 'bg-[#1C1610] text-[#E6BA64] border-[#D4A13E]/40'}`}
                      >⚙ BVH</button>
                      {ptBvhPopupOpen && (
                        <div className="absolute left-0 top-full mt-1 z-50 w-56 p-2 bg-[#201810] border border-[#D4A13E]/50 rounded-sm shadow-lg shadow-black/60 text-[10px] max-h-80 overflow-y-auto">
                          <div className="text-[#E6BA64] font-bold pb-0.5">{L('Compile Mesh', 'Compile Mesh')}</div>
                          <div className="text-[9px] text-[#8F7C62] pb-1.5 leading-snug">{L('Hanya untuk penampil mesh native V4 (pratinjau mesh di generator V4). Bake battle merender hasil voxelize — kualitas ini tidak memengaruhinya.', 'Native V4 mesh viewer only (mesh preview in the V4 generator). Battle bakes render the voxelized result — unaffected by this.')}</div>
                          <div className="flex gap-1 pb-1.5">
                            {(['full', 'balanced', 'lowest'] as const).map((q, qi) => (
                              <button key={q} onClick={() => updatePTSetting('ptMeshQuality', q)}
                                title={L('Kualitas tessellation mesh V4 di penampil mesh native (jumlah segmen lengkung): Asli 100%, Ringan 72%, Lowest 45%. Catatan: preview/bake battle merender hasil voxelize sehingga tidak terpengaruh.', 'V4 mesh tessellation quality in the native mesh viewer (curve segment count): Asli 100%, Ringan 72%, Lowest 45%. Note: battle preview/bake renders the voxelized result and is unaffected.')}
                                className={`flex-1 px-1 py-0.5 rounded-sm border ${ptSettings.ptMeshQuality === q ? 'bg-[#D4A13E] text-[#1C1610] border-[#D4A13E] font-bold' : 'bg-[#1C1610] text-[#D6C5AA] border-[#D4A13E]/30'}`}>
                                {[L('Asli', 'Asli'), L('Ringan', 'Light'), L('Lowest', 'Lowest')][qi]}
                              </button>
                            ))}
                          </div>
                          <div className="text-[#E6BA64] font-bold pb-1">{L('BVH & Optimasi V4 PT', 'BVH & V4 PT Optimization')}</div>
                          <div className="text-[9px] text-[#8F7C62] pb-1.5">{L('Global Skip BVH — geometry bake ter-posed world-space (rope stackless traversal).', 'Global Skip BVH — bake geometry is world-posed (rope stackless traversal).')}</div>
                          <label className="block pb-1">
                            <div className="flex justify-between text-[#D6C5AA]"><span>{L('Metode Split', 'Split Method')}</span></div>
                            <div className="flex gap-1 pt-0.5">
                              {(['sah', 'mid'] as const).map((m) => (
                                <button key={m} onClick={() => updatePTSetting('ptBvhSplit', m)}
                                  className={`flex-1 px-1 py-0.5 rounded-sm border ${ptSettings.ptBvhSplit === m ? 'bg-[#D4A13E] text-[#1C1610] border-[#D4A13E] font-bold' : 'bg-[#1C1610] text-[#D6C5AA] border-[#D4A13E]/30'}`}>
                                  {m.toUpperCase()}
                                </button>
                              ))}
                            </div>
                          </label>
                          <label className="block pb-1">
                            <div className="flex justify-between text-[#D6C5AA]"><span>{L('Leaf Size (Tri)', 'Leaf Size (Tri)')}</span><span className="font-mono-num text-[#E6BA64]">{ptSettings.ptBvhLeafSize}</span></div>
                            <input type="range" min={1} max={8} step={1} value={ptSettings.ptBvhLeafSize}
                              onChange={(e) => updatePTSetting('ptBvhLeafSize', Number(e.target.value))}
                              className="w-full h-2 accent-[#D4A13E]" />
                          </label>
                          <label className="flex items-center gap-1.5 pb-1 text-[#D6C5AA]" title={L('3 texel/tri (48B, albedo di-pack 1 float) = hemat 25% bandwidth', '3 texels/tri (48B, albedo packed into 1 float) = 25% less bandwidth')}>
                            <input type="checkbox" checked={ptSettings.ptPack3Texels} onChange={(e) => updatePTSetting('ptPack3Texels', e.target.checked)} className="accent-[#D4A13E]" />
                            {L('3-Texel Bit-Pack (48B/tri)', '3-Texel Bit-Pack (48B/tri)')}
                          </label>
                          <label className="flex items-center gap-1.5 pb-1 text-[#D6C5AA]" title={L('Akumulasi SPP dalam beberapa pass ping-pong', 'Accumulate SPP across ping-pong passes')}>
                            <input type="checkbox" checked={ptSettings.ptProgressive} onChange={(e) => updatePTSetting('ptProgressive', e.target.checked)} className="accent-[#D4A13E]" />
                            {L('Progressive Ping-Pong', 'Progressive Ping-Pong')}
                          </label>
                          <label className="block pb-1">
                            <div className="flex justify-between text-[#D6C5AA]"><span>{L('SPP per Pass', 'SPP per Pass')}</span><span className="font-mono-num text-[#E6BA64]">{ptSettings.ptSppPerPass}</span></div>
                            <input type="range" min={1} max={16} step={1} value={ptSettings.ptSppPerPass}
                              onChange={(e) => updatePTSetting('ptSppPerPass', Number(e.target.value))}
                              className="w-full h-2 accent-[#D4A13E]" />
                          </label>
                          <label className="flex items-center gap-1.5 pb-1 text-[#D6C5AA]">
                            <input type="checkbox" checked={ptSettings.ptQmcR2} onChange={(e) => updatePTSetting('ptQmcR2', e.target.checked)} className="accent-[#D4A13E]" />
                            {L('QMC R2 Low-Discrepancy', 'QMC R2 Low-Discrepancy')}
                          </label>
                          <label className="flex items-center gap-1.5 pb-1 text-[#D6C5AA]">
                            <input type="checkbox" checked={ptSettings.ptRussianRoulette} onChange={(e) => updatePTSetting('ptRussianRoulette', e.target.checked)} className="accent-[#D4A13E]" />
                            {L('Russian Roulette Bounce', 'Russian Roulette Bounce')}
                          </label>
                          <label className="flex items-center gap-1.5 pb-1 text-[#D6C5AA]">
                            <input type="checkbox" checked={ptSettings.ptAtrous} onChange={(e) => updatePTSetting('ptAtrous', e.target.checked)} className="accent-[#D4A13E]" />
                            {L('A-Trous Wavelet 4-Pass', 'A-Trous Wavelet 4-Pass')}
                          </label>
                          <label className="flex items-center gap-1.5 text-[#D6C5AA]">
                            <input type="checkbox" checked={ptSettings.ptShadowAnyHit} onChange={(e) => updatePTSetting('ptShadowAnyHit', e.target.checked)} className="accent-[#D4A13E]" />
                            {L('Shadow anyHit Early-Out', 'Shadow anyHit Early-Out')}
                          </label>
                          <div className="pt-1.5 border-t border-[#D4A13E]/20 mt-1.5">
                            <label className="flex items-center gap-1.5 text-[#D6C5AA] font-bold">
                              <input type="checkbox" checked={ptSettings.ptBvhEnabled} onChange={(e) => updatePTSetting('ptBvhEnabled', e.target.checked)} className="accent-[#D4A13E]" />
                              {L('BVH Aktif (OFF = brute-force lama)', 'BVH On (OFF = legacy brute-force)')}
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  </label>

                  <div className="flex items-end pb-0.5 text-[9px] text-[#8F7C62] font-mono-num">
                    WebGL2 PT · Lanczos · AO Ray · Dome · Greedy · GI · Halus
                  </div>
                </div>

                <div className="flex items-center gap-x-2.5 gap-y-1 flex-wrap pt-1 border-t border-[var(--ui-border)]/50">
                  <label className="flex items-center gap-1 text-[#D6C5AA]">
                    <span>{L('SSAA:', 'SSAA:')}</span>
                    <select
                      value={bakeSettings.maxSupersample}
                      onChange={(e) => updateBakeSetting('maxSupersample', Number(e.target.value))}
                      className="imperial-inset px-1 py-0.5 text-[10px] rounded-sm font-mono-num"
                    >
                      <option value={1}>1×</option>
                      <option value={2}>2×</option>
                      <option value={3}>3×</option>
                      <option value={4}>4×</option>
                    </select>
                  </label>
                  <label
                    className="flex items-center gap-1 text-[#D6C5AA] cursor-pointer"
                    title={L('Denoise A-trous setelah pass path-trace.', 'A-trous denoise after the path-trace passes.')}
                  >
                    <input
                      type="checkbox"
                      checked={ptSettings.denoise}
                      onChange={(e) => updatePTSetting('denoise', e.target.checked)}
                      className="accent-[#D4A13E]"
                    />
                    <span>Denoise</span>
                  </label>
                  <label className="flex items-center gap-1 text-[#D6C5AA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bakeSettings.sharpen}
                      onChange={(e) => updateBakeSetting('sharpen', e.target.checked)}
                      className="accent-[#D4A13E]"
                    />
                    <span>Sharpen</span>
                  </label>
                </div>

                {/* Resolusi bake (ppv) per kategori — disimpan di JSON tema (bakeSettings).
                    Default: Bangunan 1, Flora Fauna 1, Karakter 2, Bayangan 0.5.
                    Ubah slider -> otomatis tersimpan ke tema -> Full Bake ulang. */}
                <div className="pt-1.5 border-t border-[var(--ui-border)]/50">
                  <div className="text-[#E6BA64] text-[11px] font-semibold pb-1">
                    {L('Resolusi Bake (ppv) per Kategori', 'Bake Resolution (ppv) per Category')}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-2">
                    <label className="block">
                      <div className="flex justify-between text-[#D6C5AA] leading-tight">
                        <span title={L('Struktur & dinding', 'Structures & walls')}>{L('Bangunan', 'Buildings')}</span>
                        <span className="font-mono-num text-[#E6BA64]">{bakeSettings.ppvBuilding.toFixed(2)}×</span>
                      </div>
                      <input type="range" min={0.5} max={2} step={0.05} value={bakeSettings.ppvBuilding}
                        onChange={(e) => updateBakeSetting('ppvBuilding', Number(e.target.value))}
                        className="w-full h-2.5 accent-[#D4A13E]" />
                    </label>
                    <label className="block">
                      <div className="flex justify-between text-[#D6C5AA] leading-tight">
                        <span title={L('Pohon, semak & fauna', 'Trees, shrubs & fauna')}>{L('Flora Fauna', 'Flora & Fauna')}</span>
                        <span className="font-mono-num text-[#E6BA64]">{bakeSettings.ppvFlora.toFixed(2)}×</span>
                      </div>
                      <input type="range" min={0.5} max={2} step={0.05} value={bakeSettings.ppvFlora}
                        onChange={(e) => updateBakeSetting('ppvFlora', Number(e.target.value))}
                        className="w-full h-2.5 accent-[#D4A13E]" />
                    </label>
                    <label className="block">
                      <div className="flex justify-between text-[#D6C5AA] leading-tight">
                        <span title={L('Unit & siege (12 def) — 2x lebih tajam saat zoom close-up', 'Units & siege (12 defs) — 2x sharper on close-up zoom')}>{L('Karakter', 'Characters')}</span>
                        <span className="font-mono-num text-[#E6BA64]">{bakeSettings.ppvCharacter.toFixed(2)}×</span>
                      </div>
                      <input type="range" min={0.5} max={2} step={0.05} value={bakeSettings.ppvCharacter}
                        onChange={(e) => updateBakeSetting('ppvCharacter', Number(e.target.value))}
                        className="w-full h-2.5 accent-[#D4A13E]" />
                    </label>
                    <label className="block">
                      <div className="flex justify-between text-[#D6C5AA] leading-tight">
                        <span title={L('Semua bayangan tanah (gshadow_*) pakai satu nilai ini', 'All ground shadows (gshadow_*) use this one value')}>{L('Bayangan', 'Shadows')}</span>
                        <span className="font-mono-num text-[#E6BA64]">{bakeSettings.ppvShadow.toFixed(2)}×</span>
                      </div>
                      <input type="range" min={0.2} max={1} step={0.05} value={bakeSettings.ppvShadow}
                        onChange={(e) => updateBakeSetting('ppvShadow', Number(e.target.value))}
                        className="w-full h-2.5 accent-[#D4A13E]" />
                    </label>
                  </div>
                  {/* Frame animasi bake per klip (Ryan 22 Des 2026): Unit 4,
                      Bangunan 2 (kedip lampu), Flora 4 (sway pohon, di-resample
                      ke 8 key playback). Maks 8. Disimpan di bakeSettings.frames*.
                      Mengubahnya otomatis invalidate cache sheet per aset. */}
                  <div className="pt-1.5 border-t border-[var(--ui-border)]/50">
                    <div className="text-[#E6BA64] text-[11px] font-semibold pb-1">
                      {L('Frame Animasi per Klip (maks 8)', 'Animation Frames per Clip (max 8)')}
                    </div>
                    <div className="grid grid-cols-3 gap-x-3 gap-y-2">
                      <label className="block">
                        <div className="flex justify-between text-[#D6C5AA] leading-tight">
                          <span title={L('Tentara & siege (fauna selalu 2 frame: pose langkah kiri/kanan)', 'Soldiers & siege (fauna always 2 frames: left/right stride poses)')}>{L('Unit', 'Units')}</span>
                          <span className="font-mono-num text-[#E6BA64]">{bakeSettings.framesUnit}f</span>
                        </div>
                        <input type="range" min={1} max={8} step={1} value={bakeSettings.framesUnit}
                          onChange={(e) => updateBakeSetting('framesUnit', Number(e.target.value))}
                          className="w-full h-2.5 accent-[#D4A13E]" />
                      </label>
                      <label className="block">
                        <div className="flex justify-between text-[#D6C5AA] leading-tight">
                          <span title={L('Struktur dengan klip beranimasi (lampu kedip)', 'Structures with an animated clip (blinking lights)')}>{L('Bangunan', 'Buildings')}</span>
                          <span className="font-mono-num text-[#E6BA64]">{bakeSettings.framesStructure}f</span>
                        </div>
                        <input type="range" min={1} max={8} step={1} value={bakeSettings.framesStructure}
                          onChange={(e) => updateBakeSetting('framesStructure', Number(e.target.value))}
                          className="w-full h-2.5 accent-[#D4A13E]" />
                      </label>
                      <label className="block">
                        <div className="flex justify-between text-[#D6C5AA] leading-tight">
                          <span title={L('Pohon (sway angin, di-resample ke 8 fase)', 'Trees (wind sway, resampled to 8 phases)')}>{L('Flora', 'Flora')}</span>
                          <span className="font-mono-num text-[#E6BA64]">{bakeSettings.framesFlora}f</span>
                        </div>
                        <input type="range" min={1} max={8} step={1} value={bakeSettings.framesFlora}
                          onChange={(e) => updateBakeSetting('framesFlora', Number(e.target.value))}
                          className="w-full h-2.5 accent-[#D4A13E]" />
                      </label>
                    </div>
                    {selectedSlotDef && animNames.length > 0 && (
                      <div className="pt-2 mt-2 border-t border-[var(--ui-border)]/40">
                        <div className="text-[10px] text-[#D6C5AA] pb-1">
                          {L('Override frame per klip', 'Per-clip frame override')} ·{' '}
                          <span className="font-mono-num text-[#E6BA64]">{selectedSlotDef.id}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {animNames.map((a) => {
                            const key = `${selectedSlotDef.id}:${a}`;
                            const ov = bakeSettings.clipFrames?.[key];
                            return (
                              <label key={a} className="flex items-center gap-1 text-[10px] text-[#D6C5AA]">
                                <span className="font-mono-num">{a}</span>
                                <select
                                  value={ov ?? ''}
                                  onChange={(e) => setClipFrameOverride(a, e.target.value === '' ? null : Number(e.target.value))}
                                  title={L('Auto = ikut clip.frames aset atau slider kategori', 'Auto = use asset clip.frames or category slider')}
                                  className="imperial-inset px-1 py-0.5 text-[10px] rounded-sm text-[#F5DFAD]"
                                >
                                  <option value="">auto ({assetClipFrames(a)}f)</option>
                                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                                    <option key={n} value={n}>{n}f</option>
                                  ))}
                                </select>
                              </label>
                            );
                          })}
                        </div>
                        <div className="text-[10px] pt-1 text-[#8F7C62]">
                          {L('Override ini menang atas clip.frames aset & slider kategori; Preview Bake langsung memakainya. Klik Simpan/Bake untuk menyimpannya ke tema.', 'This override wins over asset clip.frames & category sliders; Preview Bake uses it immediately. Click Save/Bake to persist it to the theme.')}
                        </div>
                      </div>
                    )}
                    <div className="text-[10px] pt-1 text-[#8F7C62]">
                      {L('Playback otomatis menyesuaikan: aset N-frame diputar penuh, cache bake lama per aset otomatis invalid.', 'Playback adapts automatically: N-frame assets play in full; stale per-asset bake caches invalidate themselves.')}
                    </div>
                  </div>
                  <div className={`text-[10px] pt-1 ${atlasAreaPct !== null && atlasAreaPct > 100 ? 'text-red-400 font-semibold' : atlasAreaPct !== null && atlasAreaPct > 90 ? 'text-yellow-300' : 'text-[#8F7C62]'}`}>
                    {atlasAreaPct !== null
                      ? atlasAreaPct > 100
                        ? L(`Perkiraan luas atlas: ${atlasAreaPct.toFixed(1)}% — TIDAK MUAT di 4096×4096! Turunkan salah satu slider lalu Full Bake ulang.`, `Estimated atlas area: ${atlasAreaPct.toFixed(1)}% — DOES NOT FIT 4096×4096! Lower a slider, then Full Bake again.`)
                        : L(`Perkiraan luas atlas: ${atlasAreaPct.toFixed(1)}% dari 4096×4096 (dari manifest atlas tema ini).`, `Estimated atlas area: ${atlasAreaPct.toFixed(1)}% of 4096×4096 (from this theme's atlas manifest).`)
                      : L('Perkiraan luas atlas: belum ada atlas tema ini — bake sekali dulu. Default 1/1/2/0.5 terukur 82–93% di tema lain.', 'Estimated atlas area: no atlas for this theme yet — bake once first. Default 1/1/2/0.5 measured 82–93% on other themes.')}
                  </div>
                  {/* Voxelisasi flora: berapa lapisan voxel terbawah dibuang (akar
                      mengambang). Disimpan di bakeSettings.floraCropVox (default 2). */}
                  <div className="pt-1.5 border-t border-[var(--ui-border)]/50">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span
                        title={L(
                          'Jumlah lapisan voxel terbawah yang dibuang pada flora besar (pohon/rumpun) saat voxelisasi V4. 0 = jangan crop, supaya rumput kecil & akar tidak hilang.',
                          'Bottom voxel layers removed from large flora (trees/shrubs) during V4 voxelization. 0 = no crop, so small grass & roots stay intact.',
                        )}
                      >
                        {L('Flora crop', 'Flora crop')}
                      </span>
                      <span className="font-mono-num text-[#E6BA64]">{bakeSettings.floraCropVox} vox</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={8}
                      step={1}
                      value={bakeSettings.floraCropVox}
                      onChange={(e) => updateBakeSetting('floraCropVox', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                    <div className="text-[10px] text-[#8F7C62]">
                      {bakeSettings.floraCropVox === 0
                        ? L('Tidak crop flora besar — akar & rumput kecil tetap utuh.', 'No large-flora crop — roots & small grass stay intact.')
                        : L('Default 2. 0 = jangan crop flora besar (rumput kecil selalu aman).', 'Default 2. 0 = no large-flora crop (small grass is always safe).')}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="border border-[var(--ui-border)] bg-[var(--ui-inset)] rounded-sm p-1.5 space-y-1.5">
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[#B6A489] mr-0.5">{L('Contoh Hancur:', 'Ruin Sample:')}</span>
                  {(
                    [
                      ['structure.command_hq', L('Markas', 'HQ')],
                      ['wall.perimeter_h', L('Tembok', 'Wall')],
                      ['structure.main_gate', L('Gerbang', 'Gate')],
                      ['structure.house', L('Rumah', 'House')],
                      ['structure.market', L('Pasar', 'Market')],
                      ['siege.heavy_artillery', L('Artileri', 'Artillery')],
                    ] as const
                  ).map(([regId, lbl]) => (
                    <button
                      key={regId}
                      type="button"
                      onClick={() => {
                        loadRegistryPreset(regId);
                        setPreviewDamageState('breached');
                      }}
                      className={`px-1.5 py-0.5 text-[10px] rounded-sm ${canonicalSelectedSlot === regId && showBreachedPreview ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-2.5 gap-y-1">
                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Tinggi Bangunan', 'Bldg Height')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{Math.round(bakeSettings.ruinHeightRatio * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.12}
                      max={0.75}
                      step={0.02}
                      value={bakeSettings.ruinHeightRatio}
                      onChange={(e) => updateBakeSetting('ruinHeightRatio', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Tinggi Tembok', 'Wall Height')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{Math.round(bakeSettings.wallRuinHeightRatio * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.08}
                      max={0.60}
                      step={0.02}
                      value={bakeSettings.wallRuinHeightRatio}
                      onChange={(e) => updateBakeSetting('wallRuinHeightRatio', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Sebaran Puing', 'Spread')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{Math.round(bakeSettings.ruinSpread * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={0.40}
                      step={0.01}
                      value={bakeSettings.ruinSpread}
                      onChange={(e) => updateBakeSetting('ruinSpread', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Gosong', 'Scorch')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{Math.round(bakeSettings.ruinScorch * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={bakeSettings.ruinScorch}
                      onChange={(e) => updateBakeSetting('ruinScorch', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block" title={L('Resolusi voxelisasi versi HANCUR (multiplier ppv). 0.3 = grid ~33cm — bangunan berat tetap ringan saat collapse. 1 = resolusi penuh (berat!). Dipakai preview & baking.', 'Ruined-version voxelization resolution (ppv multiplier). 0.3 = ~33cm grid — heavy buildings stay light on collapse. 1 = full resolution (heavy!). Used in preview & baking.')}>
                    <div className="flex justify-between text-[#D6C5AA] leading-tight">
                      <span>{L('Resolusi Voxel Hancur', 'Ruined Voxel Resolution')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{bakeSettings.ruinVoxelPpv.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={bakeSettings.ruinVoxelPpv}
                      onChange={(e) => updateBakeSetting('ruinVoxelPpv', Number(e.target.value))}
                      className="w-full h-2.5 accent-[#D4A13E]"
                    />
                  </label>
                </div>
              </div>
            )}
            </>)}
          </section>

          {/* Preview */}
          <section className="order-1 imperial-panel p-2.5 rounded-sm space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="font-display text-xs font-bold text-[#F5DFAD] flex items-center gap-1.5">
                <Box className="w-3.5 h-3.5 text-[#D4A13E]" />
                <span>{L('Preview Bake', 'Baked Preview')}</span>
                <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded-sm bg-[var(--ui-inset)] border border-[var(--ui-border)] text-[#E6BA64]">
                  {previewBg === 'terrain'
                    ? `${L('Terrain Dummy · tanpa flora/fauna', 'Dummy Terrain · no flora/fauna')} · ${previewZoomPct}%`
                    : `${slotChoice !== 'none' ? slotChoice : (current.name ?? 'Voxel')} · ${atlasView ? `${atlasView.spriteW}×${atlasView.spriteH}px @ppv ${atlasView.spritePpv}${atlasView.shadowPpv !== undefined ? ` · gs ${atlasView.shadowPpv}` : ''} (${atlasView.cols}f · ${previewZoomPct}%)` : `${bakedPreview.cw}×${bakedPreview.ch}px (${bakedPreview.cols}f · ${previewZoomPct}%)`}${currentV4Scale !== 1 ? ` · V4 ×${currentV4Scale}` : ''}`}
                </span>
              </h2>
              <div className="flex items-center gap-1.5 flex-1 min-w-[160px] max-w-[260px]">
                <input
                  id="asset-name-input"
                  value={assetNameDraft}
                  onChange={(e) => {
                    const v = e.target.value;
                    setAssetNameDraft(v);
                    if (v.trim()) setCurrent((prev) => ({ ...prev, name: v }));
                  }}
                  placeholder={L('Nama aset…', 'Asset name…')}
                  className="imperial-inset px-2 py-0.5 text-[11px] rounded-sm text-[#F5DFAD] w-full"
                />
              </div>
              <div className="flex gap-1 flex-wrap items-center">
                {supportsBreachedPreview && (
                  <div className="flex items-center gap-0.5 rounded-sm bg-[var(--ui-inset)] p-0.5 border border-[var(--ui-border)] mr-1">
                    <button
                      type="button"
                      onClick={() => setPreviewDamageState('intact')}
                      className={`px-2 py-0.5 text-[10px] rounded-sm ${!showBreachedPreview ? 'imperial-btn-primary font-bold' : 'text-[#B6A489] hover:text-[#F5DFAD]'}`}
                    >
                      {L('Utuh', 'Intact')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewDamageState('breached');
                        setSettingTab('ruin');
                      }}
                      className={`px-2 py-0.5 text-[10px] rounded-sm ${showBreachedPreview ? 'bg-[#8F2D22] border border-[#E87A6B]/70 text-[#FFE8E4] font-bold' : 'text-[#D89A8E] hover:text-[#FFE0D8]'}`}
                    >
                      {L('Versi Hancur', 'Breached')}
                    </button>
                  </div>
                )}
                {!showBreachedPreview && animNames.map((a) => (
                  <button key={a} onClick={() => { setPreviewAnim(a); timeRef.current = 0; }} className={`px-1.5 py-0.5 text-[10px] rounded-sm ${a === activeAnim ? 'imperial-btn-primary' : 'imperial-btn'}`} title={L('Jumlah frame bake klip ini', 'Baked frame count for this clip')}>{a} <span className="opacity-70 font-mono-num">{assetClipFrames(a)}f</span></button>
                ))}
              </div>
              {voxelProgress && (
                <div className="text-[10px] text-[#E9C46A] px-1 py-0.5">
                  {L('Memvoxelize…', 'Voxelizing…')} {L('part', 'part')} {voxelProgress.partIndex + 1}/{voxelProgress.partCount} · {voxelProgress.voxelsDone.toLocaleString('id-ID')} voxel
                </div>
              )}
            </div>

            <div
              ref={previewBoxRef}
              onMouseDown={(e) => {
                const el = previewBoxRef.current;
                if (!el) return;
                previewDragRef.current = { active: true, x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop };
              }}
              onMouseMove={(e) => {
                const el = previewBoxRef.current;
                const d = previewDragRef.current;
                if (!el || !d.active) return;
                el.scrollLeft = d.sl - (e.clientX - d.x);
                el.scrollTop = d.st - (e.clientY - d.y);
              }}
              onMouseUp={() => { previewDragRef.current.active = false; }}
              onMouseLeave={() => { previewDragRef.current.active = false; }}
              className="imperial-inset rounded-sm p-2 h-[290px] xl:h-[325px] overflow-auto flex relative select-none cursor-grab active:cursor-grabbing"
              style={checkerStyle}
              title={L('Scroll mouse untuk zoom, drag untuk geser', 'Scroll mouse wheel to zoom, drag to pan')}
            >
              {previewBg === 'terrain' && (
                <div className="absolute inset-0 overflow-hidden pointer-events-none rounded-sm z-0">
                  <TerrainBakePreview
                    palette={themeTerrainPalette}
                    zoomPct={previewZoomPct}
                    fakeVoxel={fakeVoxel}
                    terrainDetail={detailNoise}
                    grassShader={grassShader}
                    fillWidth={previewBoxSize.w}
                    fillHeight={previewBoxSize.h}
                  />
                </div>
              )}
              {useAtlasPreview && !atlasView && (
                <div className="absolute inset-0 z-20 flex items-center justify-center text-[11px] text-[#B6A489] pointer-events-none text-center px-4">
                  {atlasPreviewError
                    ? `Bake preview gagal: ${atlasPreviewError}`
                    : atlasPreviewBusy
                      ? `${L('Bake 1 aset…', 'Baking 1 asset…')} ${atlasPreviewBusy.stage} · ${(atlasPreviewBusy.elapsedMs / 1000).toFixed(1)}s`
                      : L('Bake 1 aset…', 'Baking 1 asset…')}
                </div>
              )}
              {useAtlasPreview && atlasView && atlasPreviewBusy && (
                <div className="absolute top-1.5 right-1.5 z-20 px-2 py-1 rounded-sm bg-[#160F09]/90 border border-[#D4A13E]/60 text-[10px] text-[#E6BA64] pointer-events-none">
                  {L('Bake 1 aset…', 'Baking 1 asset…')} {atlasPreviewBusy.stage} · {(atlasPreviewBusy.elapsedMs / 1000).toFixed(1)}s
                </div>
              )}
              {useAtlasPreview && atlasView && !atlasPreviewBusy && atlasPreviewWarning && (
                <div className="absolute top-1.5 right-1.5 z-20 px-2 py-1 rounded-sm bg-[#160F09]/90 border border-[#C8643C]/70 text-[10px] text-[#F0A070] pointer-events-none">
                  ⚠ {atlasPreviewWarning}
                </div>
              )}
              <div className="relative z-10 m-auto flex items-start gap-3">
                {([
                  { ref: assetCanvasRef, label: L('Aset', 'Asset') },
                  { ref: shadowCanvasRef, label: 'GShadow' },
                  { ref: canvasRef, label: L('Komposit', 'Composite') },
                ] as const).map((p) => (
                  <div key={p.label} className="flex flex-col items-center gap-1 shrink-0">
                    <span className="text-[10px] font-bold text-[#D6C5AA] uppercase tracking-wide">{p.label}</span>
                    <canvas
                      ref={p.ref}
                      width={previewCanvasW}
                      height={previewCanvasH}
                      style={{
                        width: previewCanvasW,
                        height: previewCanvasH,
                        flexShrink: 0,
                        imageRendering: previewZoomPct >= 400 ? 'pixelated' : 'auto',
                      }}
                      className="block pixel-canvas"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-[11px]">
              <span className="text-[#D6C5AA] font-bold shrink-0">{L('Zoom:', 'Zoom:')}</span>
              <input
                type="range"
                min={100}
                max={1200}
                step={25}
                value={previewZoomPct}
                onChange={(e) => setPreviewZoomPct(Number(e.target.value))}
                className="flex-1 min-w-[90px] h-3 accent-[#D4A13E]"
              />
              <span className="font-mono-num text-[#E6BA64] w-10 text-right shrink-0">{previewZoomPct}%</span>
              <div className="flex gap-1">
                {[100, 200, 400, 800].map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setPreviewZoomPct(z)}
                    className={`px-1.5 py-0.5 text-[10px] rounded-sm font-mono-num ${previewZoomPct === z ? 'imperial-btn-primary' : 'imperial-btn'}`}
                  >
                    {z}%
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const boxW = (previewBoxRef.current?.clientWidth ?? 440) - 24;
                    const boxH = (previewBoxRef.current?.clientHeight ?? 310) - 24;
                    const fitScale = Math.max(0.25, Math.min(boxW / (atlasView ? atlasView.baseW : bakedPreview.cw), boxH / (atlasView ? atlasView.baseH : bakedPreview.ch)));
                    setPreviewZoomPct(Math.max(100, Math.min(1200, Math.round((fitScale * 400) / 25) * 25)));
                  }}
                  className="imperial-btn px-1.5 py-0.5 text-[10px] rounded-sm"
                >
                  Fit
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button onClick={() => setPlaying((p) => !p)} className="imperial-btn-primary px-2 py-1 text-[11px] rounded-sm flex items-center gap-1">
                {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {playing ? 'Pause' : 'Play'}
              </button>
              <input
                type="range" min={0} max={scrubMax} step={0.01} value={Math.min(scrubMax, displayTime)}
                onChange={(e) => { const v = Number(e.target.value); timeRef.current = v; setDisplayTime(v); }}
                className="flex-1 min-w-[100px] h-3 accent-[#D4A13E]"
              />
              <span className="text-[10px] font-mono-num text-[#B6A489]">{displayTime.toFixed(2)}s / {duration.toFixed(2)}s</span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
              <span className="text-[#D6C5AA] font-bold">{L('Arah:', 'Dir:')}:</span>
              {VOXEL_8_ANGLES.map((a) => (
                <button key={a.id} onClick={() => setDir8(a.id)} className={`px-1.5 py-0.5 rounded-sm ${a.id === dir8 ? 'imperial-btn-primary' : 'imperial-btn'}`}>{a.label} {a.sub}</button>
              ))}
              <span className="text-[#D6C5AA] font-bold ml-1">BG:</span>
              {(['checker', 'dark', 'light', 'terrain'] as const).map((b) => (
                <button
                  key={b}
                  onClick={() => {
                    setPreviewBg(b);
                    if (b === 'terrain') setPreviewZoomPct(200); // zoom acuan terrain (mirip tampilan game)
                  }}
                  className={`px-1.5 py-0.5 rounded-sm capitalize flex items-center gap-1 ${b === previewBg ? 'imperial-btn-primary' : 'imperial-btn'}`}
                >
                  {b === 'checker' ? 'Alpha' : b === 'terrain' ? <><Mountain className="w-3 h-3" />Terrain</> : b}
                </button>
              ))}
              <button
                type="button"
                onClick={toggleFakeVoxel}
                className={`px-1.5 py-0.5 rounded-sm ${fakeVoxel ? 'imperial-btn-primary' : 'imperial-btn'}`}
                title={L('Terasering fake voxel saat render (setting render game)', 'Fake voxel terracing at render time (game render setting)')}
              >
                {L('Fake Voxel', 'Fake Voxel')} {fakeVoxel ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={toggleDetailNoise}
                className={`px-1.5 py-0.5 rounded-sm ${detailNoise ? 'imperial-btn-primary' : 'imperial-btn'}`}
                title={L('Detail noise tanah saat render — slider Variasi Tekstur Detail mengatur kontrasnya saat ON (setting render game)', 'Terrain noise detail at render time — the Texture Detail Variation slider controls its contrast when ON (game render setting)')}
              >
                {L('Detail Noise', 'Detail Noise')} {detailNoise ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={toggleGrassShader}
                className={`px-1.5 py-0.5 rounded-sm ${grassShader ? 'imperial-btn-primary' : 'imperial-btn'}`}
                title={L('Shader rumput: garis bilah rumput berdiri di area hijau, bawah gelap dan atas terang (setting render game)', 'Grass shader: standing grass blade lines in green areas, darker at the bottom and lighter at the top (game render setting)')}
              >
                {L('Rumput', 'Grass')} {grassShader ? 'ON' : 'OFF'}
              </button>
              <label className="flex items-center gap-1 ml-1 text-[#D6C5AA]"><input type="checkbox" checked={shadow} onChange={(e) => setShadow(e.target.checked)} className="accent-[#D4A13E]" /> Shadow</label>
            </div>

            <div className="border-t border-[#47331F] pt-2 text-[10px] leading-relaxed flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                {validation.errors.length === 0 ? (
                  <span className="flex items-center gap-1 font-bold text-[#7EE092]"><ShieldCheck className="w-3.5 h-3.5" /> {L('Valid terhadap spek', 'Spec-valid')}</span>
                ) : (
                  <span className="flex items-center gap-1 font-bold text-[#F08A7A]"><AlertTriangle className="w-3.5 h-3.5" /> {validation.errors.length} error</span>
                )}
                <span className="text-[#B6A489]">
                  {showBreachedPreview
                    ? `${L('Tinggi Reruntuhan', 'Ruin Height')} ${previewHeight} (${L('dari', 'from')} ${validation.height}) · ${previewVoxelCount} voxels`
                    : `Tinggi ${validation.height} voxel · ${Object.keys(current.parts ?? {}).length} parts · ${voxelCount} voxels · ${Object.keys(current.palette ?? {}).length} warna`}
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                <button
                  type="button"
                  onClick={() => { soundFX.playClick(); setShowPasteHistory((v) => !v); }}
                  className={`px-2 py-1 text-[10px] rounded-sm flex items-center gap-1 ${showPasteHistory ? 'imperial-btn-primary' : 'imperial-btn'}`}
                  title={L('Lihat & rollback versi sebelum paste', 'View & roll back pre-paste versions')}
                >
                  <History className="w-3 h-3" /> {L('Histori', 'History')} ({pasteHistory.length})
                </button>
                <button
                  type="button"
                  onClick={() => void pasteJsonFromClipboard()}
                  className="imperial-btn px-2 py-1 text-[10px] rounded-sm flex items-center gap-1"
                  title={L('Tempel JSON aset voxel atau V4 (forge-mesh-v4 / Mars V4 / dustforge / assetsV4[]) dari clipboard ke preview', 'Paste voxel or V4 asset JSON (forge-mesh-v4 / Mars V4 / dustforge / assetsV4[]) from clipboard into the preview')}
                >
                  <ClipboardPaste className="w-3 h-3" /> Paste json
                </button>
                <button onClick={() => downloadText(JSON.stringify(current, null, 1), `${(current.name ?? 'voxel').replace(/[^\w-]+/g, '_')}.voxel.json`)} className="imperial-btn px-2 py-1 text-[10px] rounded-sm flex items-center gap-1">
                  <Download className="w-3 h-3" /> {L('Unduh JSON', 'Download JSON')}
                </button>
                <button
                  type="button"
                  onClick={() => void applyCurrentToTheme()}
                  disabled={applyingAsset || themeBusy}
                  className="imperial-btn-primary px-2 py-1 text-[10px] rounded-sm flex items-center gap-1 font-bold disabled:opacity-40"
                  title={slotChoice !== 'none'
                    ? `${L('Simpan aset preview ke slot tema terpilih', 'Save previewed asset to the selected theme slot')}: ${slotChoice}`
                    : L('Pilih slot aset di daftar kanan dulu', 'Pick an asset slot in the right list first')}
                >
                  <Save className={`w-3 h-3 ${applyingAsset ? 'animate-pulse' : ''}`} />
                  {applyingAsset ? L('Menyimpan…', 'Saving…') : L('Apply ke Tema', 'Apply to Theme')}
                </button>
              </div>
              {showPasteHistory && (
                <div className="w-full border border-[#47331F] bg-[#160F09] rounded-sm p-2 space-y-1">
                  {pasteHistory.length === 0 ? (
                    <p className="text-[#8F7C62]">
                      {L('Belum ada histori. Setiap paste menyimpan versi sebelumnya.', 'No history yet. Each paste stores the previous version.')}
                    </p>
                  ) : pasteHistory.map((h) => (
                    <div key={h.id} className="flex items-center gap-2">
                      <span className="flex-1 min-w-0 truncate text-[#D6C5AA]">
                        {h.label}
                        <span className="text-[#8F7C62]"> · {new Date(h.at).toLocaleTimeString()}</span>
                      </span>
                      <span className="font-mono-num text-[#8F7C62] shrink-0">{countEntryVoxels(h.character)} vx</span>
                      <button
                        type="button"
                        onClick={() => restorePasteVersion(h.id)}
                        className="imperial-btn px-2 py-0.5 text-[10px] rounded-sm flex items-center gap-1 shrink-0"
                        title={L('Kembalikan preview ke versi ini', 'Restore the preview to this version')}
                      >
                        <Undo2 className="w-3 h-3" /> Rollback
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {pasteNotice && (
                <span className={`w-full ${pasteNotice.error ? 'text-[#F0A698]' : 'text-[#9EE896]'}`}>{pasteNotice.text}</span>
              )}
              {validation.errors.length > 0 && (
                <ul className="w-full mt-1 text-[#F0A698] list-disc list-inside">
                  {validation.errors.slice(0, 6).map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              )}
              {validation.warnings.length > 0 && (
                <ul className="w-full mt-1 text-[#D8B56A] list-disc list-inside">
                  {validation.warnings.slice(0, 4).map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              )}
            </div>
          </section>
        </div>

        {/* Right (order-3 on desktop): Server Voxel Themes & Always-Visible Asset List */}
        <div className="lg:order-3 min-w-0 overflow-y-auto p-3 space-y-3 min-h-0 border-t lg:border-t-0 lg:border-l border-[var(--ui-border)] bg-[var(--ui-panel-deep)]">
          <section className="imperial-panel p-3 rounded-sm space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="font-display text-xs font-bold text-[#F5DFAD] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#D4A13E]" /> {L('Operasi Atlas & Tema', 'Atlas & Theme Actions')}
              </h3>
              <span className="text-[10px] px-2 py-0.5 rounded-sm bg-[#27381F] border border-[#7EE092]/50 text-[#CFFFD8]">
                {L('Aktif di Game', 'Active in Game')}: {themes.find((t) => t.id === activeThemeId)?.name ?? activeThemeId}
              </span>
            </div>

            {serverError && (
              <p className="text-[11px] text-[#F08A7A] bg-[#361A16] border border-[#B84A38] px-2.5 py-1.5 rounded-sm">
                {serverError}
              </p>
            )}

            {lightingDirty && (
              <div className="text-[10px] text-[#F5DFAD] bg-[#3A2714] border border-[#E6BA64]/60 px-2.5 py-1.5 rounded-sm space-y-1.5">
                <div className="flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#E6BA64] shrink-0 mt-0.5" />
                  <span>
                    {L(
                      'Setting lighting/post berubah. Aset yang sudah di-cache tetap memakai lighting lama — bake inkremental tidak akan mengubah shading mereka.',
                      'Lighting/post settings changed. Cached assets keep their old shading — incremental bake will not update them.',
                    )}
                  </span>
                </div>
                <div className="flex gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => { soundFX.playClick(); resetOldLighting(); }}
                    className="imperial-btn px-2 py-0.5 rounded-sm text-[10px]"
                  >
                    <Undo2 className="w-3 h-3 inline mr-1" />
                    {L('Reset Lighting Lama', 'Reset Old Lighting')}
                  </button>
                  <button
                    type="button"
                    onClick={() => { soundFX.playClick(); void bakeAndPublishServerAtlas(false, true); }}
                    disabled={exportingAtlas}
                    className="imperial-btn-primary px-2 py-0.5 rounded-sm text-[10px] font-bold disabled:opacity-50"
                  >
                    {L('Full Bake (semua aset)', 'Full Bake (all assets)')}
                  </button>
                  {exportingAtlas && (
                    <button
                      type="button"
                      onClick={stopAtlasBake}
                      className="px-2 py-0.5 rounded-sm text-[10px] font-bold bg-[#8F241A] hover:bg-[#B32D20] border border-[#F08A7A] text-[#FFE5E0]"
                    >
                      <Square className="w-2.5 h-2.5 inline mr-1 fill-current" />
                      {L('Stop Bake', 'Stop Bake')}
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-[10px] border-t border-[var(--ui-border)]/60 pt-2">
              <span className="text-[#B6A489]">{L('Status Atlas Server:', 'Server Atlas Status:')}</span>
              {isServerAtlasReady ? (
                <span className="px-2 py-0.5 rounded-sm bg-[#1D3520] border border-[#54C77B]/60 text-[#CFFFD8] font-bold">
                  ✓ {L('Sudah Dibake & Siap', 'Baked & Up-to-date')}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-sm bg-[#3A2714] border border-[#E6BA64]/60 text-[#F5DFAD]">
                  ⚠ {selectedThemeSummary?.hasBakedAtlas
                    ? L(
                        selectedThemeSummary.atlasStatusReason === 'incomplete'
                          ? 'Atlas Belum Lengkap (perlu Full Bake)'
                          : selectedThemeSummary.atlasStatusReason === 'bake_settings_changed'
                            ? 'Perlu Re-bake (setting bake berubah)'
                            : 'Perlu Re-bake (aset berubah)',
                        `Needs Re-bake (${selectedThemeSummary.atlasStatusReason ?? 'stale'})`,
                      )
                    : L('Belum Dibake', 'Not Baked Yet')}
                </span>
              )}
            </div>

            <div className="flex gap-2 flex-wrap">
              <button onClick={() => void bakeAndPublishServerAtlas(false)} disabled={exportingAtlas} className="imperial-btn-primary px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-50 font-bold">
                <Layers className="w-3.5 h-3.5" /> {exportingAtlas ? `${L('Baking Atlas 4096²', 'Baking 4096² Atlas')} ${atlasBakeStatus}` : L('Bake ke Server (Inkremental)', 'Bake to Server (Incremental)')}
              </button>
              {exportingAtlas && (
                <button
                  type="button"
                  onClick={stopAtlasBake}
                  className="px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5 font-bold bg-[#8F241A] hover:bg-[#B32D20] border border-[#F08A7A] text-[#FFE5E0]"
                  title={L('Hentikan proses bake sekarang jika ada setting yang lupa diubah', 'Stop baking now if you forgot to change something')}
                >
                  <Square className="w-3 h-3 fill-current" /> {L('Stop Bake', 'Stop Bake')}
                </button>
              )}
              <button onClick={() => void bakeAndPublishServerAtlas(false, true)} disabled={exportingAtlas} className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-50" title={L('Abaikan cache, bake ulang semua aset (wajib setelah ubah lighting)', 'Ignore cache, rebake every asset (required after lighting changes)')}>
                <RefreshCw className="w-3.5 h-3.5" /> {L('Full Bake', 'Full Bake')}
              </button>
              <button onClick={() => void downloadBakedOrBakeAtlas()} disabled={exportingAtlas} className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-50">
                <Download className="w-3.5 h-3.5" />
                {isServerAtlasReady
                  ? L('Unduh Atlas Server (.png/.json)', 'Download Server Atlas (.png/.json)')
                  : L('Bake & Unduh Atlas (.png/.json)', 'Bake & Download Atlas (.png/.json)')}
              </button>
              <button onClick={() => setShowTextEditor(true)} className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5">
                <Type className="w-3.5 h-3.5 text-[#E6BA64]" /> {L('Teks & Proyektil Unit', 'Unit Texts & Projectiles')}
              </button>
            </div>

            <div className="text-[10px] text-[#B6A489] border border-[var(--ui-border)]/60 bg-[var(--ui-inset)] rounded-sm px-2.5 py-1.5">
              {L(
                'Resolusi bake diatur slider di atas (Bangunan 1 / Flora Fauna 1 / Karakter 2 / Bayangan 0.5) dan tersimpan di JSON tema — bukan di localStorage. Ukuran di layar saat zoom normal tidak berubah. Full Bake ulang per tema untuk menerapkan; kalau luas atlas >100% jangan bake dulu, turunkan slider.',
                'Bake resolution is set by the sliders above (Buildings 1 / Flora & Fauna 1 / Characters 2 / Shadows 0.5) and saved in the theme JSON — not in localStorage. On-screen size at normal zoom is unchanged. Full Bake each theme to apply; if atlas area is over 100%, lower a slider first.',
              )}
            </div>

            {/* 20 Curated UI Background Themes Selector */}
            <div className="border border-[var(--ui-border)] bg-[var(--ui-inset)] rounded-sm p-2 space-y-1.5 text-[10px]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-display font-bold text-[#E6BA64] flex items-center gap-1.5 text-[11px]">
                  <Palette className="w-3.5 h-3.5" />
                  {L('Tema Warna UI (20 Pilihan)', 'UI Color Theme (20 Presets)')}
                </span>
                <span className="text-[#9E8B70] truncate max-w-[140px]">
                  {savingUiTheme
                    ? L('Menyimpan…', 'Saving…')
                    : (lang === 'en'
                        ? UI_THEME_PRESETS.find((p) => p.id === activeUiPresetId)?.enName
                        : UI_THEME_PRESETS.find((p) => p.id === activeUiPresetId)?.name) ?? ''}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {UI_THEME_PRESETS.map((preset) => {
                  const isSel = activeUiPresetId === preset.id;
                  const title = lang === 'en' ? preset.enName : preset.name;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={savingUiTheme}
                      onClick={() => void selectUiThemePreset(preset.id)}
                      title={title}
                      className={`group rounded-sm px-1 py-1 border text-left transition-all flex items-center gap-1 min-w-0 ${
                        isSel
                          ? 'ring-1 ring-white border-white shadow-sm'
                          : 'border-white/15 hover:border-white/50 opacity-90 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: preset.theme.background }}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/30"
                        style={{ backgroundColor: preset.theme.accent }}
                      />
                      <span
                        className="text-[9px] truncate font-medium"
                        style={{ color: preset.theme.text }}
                      >
                        {title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Theme Factions & Voxel Actors Preview */}
            <div className="border border-[var(--ui-border)] bg-[var(--ui-inset)] rounded-sm p-2.5 space-y-2 text-[10px]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-display font-bold text-[#E6BA64] text-[11px]">
                  {L('Faksi & Aktor Tema (Potret Voxel)', 'Theme Factions & Voxel Actors')}
                </span>
                <span className="text-[#9E8B70]">
                  {resolvedThemeCast.hasExplicitThemeFactions
                    ? L('Kustom Tema', 'Theme Custom')
                    : selectedThemeId === 'default'
                      ? L('Bawaan + Voxel', 'Builtin + Voxel')
                      : L('Auto dari Aset Tema', 'Auto from Theme Assets')}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                {resolvedThemeCast.factions.map((fac) => {
                  const actor = resolvedThemeCast.officers.find((o) => o.id === fac.rulerOfficerId);
                  return (
                    <button
                      key={fac.id}
                      type="button"
                      onClick={() => {
                        if (actor?.voxelCharacter) {
                          setCurrent(actor.voxelCharacter);
                          setSlotChoice(actor.voxelSlot && VOXEL_REGISTRY_BY_ID[actor.voxelSlot] ? actor.voxelSlot : 'none');
                          setPreviewDamageState('intact');
                          timeRef.current = 0;
                        }
                      }}
                      className="imperial-inset p-1.5 rounded-sm flex items-center gap-2 text-left hover:border-[#D4A13E]/70 transition-colors"
                      title={L('Klik untuk pratinjau model voxel aktor ini', 'Click to preview this actor voxel model')}
                    >
                      {actor && (
                        <OfficerPortrait
                          officer={actor}
                          size={32}
                          bakeSettings={bakeSettings}
                          accentColor={fac.color}
                        />
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-[#F5DFAD] truncate">
                          {fac.hanzi} · {fac.name}
                        </div>
                        <div className="text-[9px] text-[#B6A489] truncate">
                          {actor?.name}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Theme Music & SFX Inspector / Audition */}
            <div className="border border-[#47331F] bg-[#160F09] rounded-sm p-2.5 space-y-2 text-[10px]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-display font-bold text-[#E6BA64] flex items-center gap-1.5 text-[11px]">
                  <Music className="w-3.5 h-3.5" />
                  {L('Musik & SFX Tema', 'Theme Music & SFX')}
                </span>
                <span className="text-[#9E8B70] font-mono-num">
                  {(['menu', 'battle', 'victory', 'defeat'] as const).filter((k) => Boolean(themeMusic?.[k])).length}/4 BGM ·{' '}
                  {(['ranged', 'melee', 'heavyArtillery', 'directArtillery', 'horn', 'drum', 'collapse', 'click'] as const).filter((k) => Boolean(themeSfx?.[k]?.layers?.length)).length}/8 SFX
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    ['menu', L('Menu', 'Menu'), 'menu_three_kingdoms'],
                    ['battle', L('Battle', 'Battle'), 'battle_three_kingdoms'],
                    ['victory', L('Menang', 'Victory'), 'victory'],
                    ['defeat', L('Kalah', 'Defeat'), 'defeat'],
                  ] as const
                ).map(([slot, label, fallbackId]) => {
                  const song = themeMusic?.[slot];
                  const isCustom = Boolean(song);
                  const isPlayingThis = playingMusicSlot === slot && soundFX.isMusicPlaying();
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => {
                        if (isPlayingThis) {
                          soundFX.stopMusic();
                          setPlayingMusicSlot(null);
                        } else {
                          soundFX.previewThemeMusic(slot, fallbackId);
                          setPlayingMusicSlot(slot);
                        }
                      }}
                      className={`px-1.5 py-1 rounded-sm border text-left flex items-center justify-between gap-1 ${
                        isPlayingThis
                          ? 'bg-[#294423] border-[#7EE092] text-[#D8FFE0] font-bold'
                          : isCustom
                            ? 'bg-[#261B12] border-[#8A6938] text-[#F5DFAD] hover:border-[#D4A13E]'
                            : 'bg-[#1B130C] border-[#3C2B1A] text-[#9E8B70] hover:text-[#D6C5AA]'
                      }`}
                      title={
                        isCustom
                          ? `${label}: ${song?.bpm ?? 120} BPM · ${song?.channels?.length ?? 0} ch`
                          : `${label}: Default MIDI fallback`
                      }
                    >
                      <span className="flex items-center gap-1 truncate">
                        {isPlayingThis ? <Square className="w-2.5 h-2.5 shrink-0" /> : <Play className="w-2.5 h-2.5 shrink-0" />}
                        <span className="truncate">{label}</span>
                      </span>
                      <span className="text-[8px] opacity-80 shrink-0">{isCustom ? `${song?.bpm ?? 120}` : 'Def'}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={async (ev) => {
                    const btn = ev.currentTarget;
                    const origText = btn.textContent || 'Bake Musik (.ogg)';
                    btn.disabled = true;
                    try {
                      soundFX.setThemeAudio(themeMusic ?? null, themeSfx ?? null, selectedThemeId);
                      const res = await soundFX.bakeThemeMusicToServer(selectedThemeId, (slot, idx, total) => {
                        btn.textContent = `Baking ${slot} (${idx}/${total})…`;
                      });
                      const mb = (res.totalBytes / (1024 * 1024)).toFixed(1);
                      btn.textContent = `✓ ${res.saved.length} OGG (${mb} MB)`;
                      pushSystem(`${L('Musik tema berhasil dibake ke server OGG', 'Theme music baked to server OGG')}: ${res.saved.join(', ')} (${mb} MB).`);
                      setTimeout(() => { btn.textContent = origText; }, 3000);
                    } catch (err) {
                      btn.textContent = origText;
                      pushSystem(`${L('Bake musik OGG gagal', 'OGG music bake failed')}: ${err instanceof Error ? err.message : String(err)}`);
                    } finally {
                      btn.disabled = false;
                    }
                  }}
                  className="imperial-btn px-2 py-1 rounded-sm text-[10px] font-bold text-[#F5DFAD] disabled:opacity-50"
                  title={L('Render offline 4 lagu tema lalu encode langsung ke .ogg di server (CPU 0.1%, tanpa stutter saat perang)', 'Offline-render all 4 theme music tracks and encode them directly to server .ogg files (0.1% CPU, zero stutter in battle)')}
                >
                  Bake Musik (.ogg)
                </button>
              </div>

              <div className="flex flex-wrap gap-1 pt-1 border-t border-[#2E2012]">
                <span className="text-[#8F7C62] flex items-center gap-1 mr-0.5">
                  <Volume2 className="w-3 h-3" /> SFX:
                </span>
                {(
                  [
                    ['ranged', L('J.Jauh', 'Ranged')],
                    ['melee', L('Melee', 'Melee')],
                    ['heavyArtillery', L('Art.Berat', 'HvyArt')],
                    ['directArtillery', L('Art.Lurus', 'DirArt')],
                    ['horn', L('Terompet', 'Horn')],
                    ['drum', L('Genderang', 'Drum')],
                    ['collapse', L('Runtuh', 'Collapse')],
                    ['click', L('Klik', 'Click')],
                  ] as [ThemeSfxSlot, string][]
                ).map(([slot, label]) => {
                  const hasCustom = Boolean(themeSfx?.[slot]?.layers?.length);
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => soundFX.previewSfx(slot)}
                      className={`px-1.5 py-0.5 rounded-sm border text-[9px] ${
                        hasCustom
                          ? 'bg-[#282016] border-[#D4A13E]/70 text-[#F5DFAD] hover:bg-[#3A2B18]'
                          : 'bg-[#19120B] border-[#382818] text-[#9E8B70] hover:text-[#EDE0C8]'
                      }`}
                      title={hasCustom ? `${label} (Custom tema)` : `${label} (Default)`}
                    >
                      {hasCustom ? '✓ ' : ''}
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[#47331F] pt-2.5 text-[11px]">
              <span className="font-display font-bold text-[#E6BA64]">
                {L(`Daftar Aset Tema (${VOXEL_ASSET_REGISTRY.length} Slot)`, `Theme Asset List (${VOXEL_ASSET_REGISTRY.length} Slots)`)}
              </span>
              <span className="text-[10px] font-mono-num text-[#B6A489]">
                {libraryByRegistryId.size}/{VOXEL_ASSET_REGISTRY.length} {L('terisi', 'filled')}
              </span>
            </div>

            <p className="text-[10px] text-[#8F7C62]">
              {L('Mode review tema (read-only): klik aset di bawah untuk inspeksi preview. Pembuatan/revisi aset dilakukan agen eksternal via VOXEL_ASSET_CONTRACT.md. Ikon ⟳ di tiap baris = bake ulang aset itu SAJA ke atlas server (aset lain tidak disentuh).', 'Read-only theme review: click any asset below to inspect its baked preview. Asset authoring/edits are done by an external agent via VOXEL_ASSET_CONTRACT.md. The ⟳ icon on each row = rebake ONLY that asset into the server atlas (other assets untouched).')}
            </p>

            {singleBakeId && (
              <p className="text-[10px] text-[#E6BA64]">
                {L('Single bake', 'Single bake')}: {singleBakeId}{atlasBakeStatus ? ` · ${atlasBakeStatus}` : ''}
                <button type="button" onClick={stopAtlasBake} className="ml-2 underline hover:text-[#FFE484]">
                  {L('Stop', 'Stop')}
                </button>
              </p>
            )}

            <input
              value={assetSearchQuery}
              onChange={(e) => setAssetSearchQuery(e.target.value)}
              placeholder={L('Cari aset (nama / slot …)', 'Search assets (name / slot …)')}
              className="w-full imperial-inset px-2.5 py-1.5 text-xs rounded-sm text-[#F5DFAD]"
            />

            <div className="space-y-1.5 max-h-[62vh] overflow-y-auto pr-1">
              {VOXEL_ASSET_REGISTRY
                .filter((d) => {
                  const q = assetSearchQuery.trim().toLowerCase();
                  if (!q) return true;
                  const entry = libraryByRegistryId.get(d.id);
                  const title = entry?.name ?? d.label.id ?? d.label.en;
                  return title.toLowerCase().includes(q) || d.id.toLowerCase().includes(q) || (d.label.en ?? '').toLowerCase().includes(q);
                })
                .map((d) => {
                const entry = libraryByRegistryId.get(d.id);
                const isActiveSlot = slotChoice === d.id;
                const displayTitle = entry?.name ?? (lang === 'en' ? d.label.en : d.label.id);
                const partCount = entry?.character ? Object.keys(entry.character.parts ?? {}).length : undefined;
                const isBakingThis = singleBakeId === d.id;
                const canSingleBake = !!selectedThemeSummary?.hasBakedAtlas;
                return (
                  <div
                    key={d.id}
                    className={`flex items-stretch imperial-inset rounded-sm transition-colors ${
                      isActiveSlot
                        ? 'border-[#FFE484] bg-[#362714]'
                        : 'hover:border-[#D4A13E]/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => loadRegistryPreset(d.id)}
                      className="flex-1 min-w-0 flex items-center gap-2 px-2.5 py-2 text-[11px] text-left"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-[#F5DFAD] truncate">{displayTitle}</div>
                        <div className="text-[#8F7C62] text-[10px] truncate">
                          {partCount != null ? `${partCount} parts · ` : ''}{d.id}
                        </div>
                      </div>
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded-sm shrink-0 ${
                          entry
                            ? 'bg-[#2D4B26] text-[#9EE896]'
                            : 'bg-[#261B12] text-[#8F7C62]'
                        }`}
                      >
                        {entry ? '✓' : 'Default'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        soundFX.playClick();
                        void bakeSingleAssetToServer(d.id);
                      }}
                      disabled={exportingAtlas || !!singleBakeId || !canSingleBake}
                      title={
                        canSingleBake
                          ? L('Bake ulang HANYA aset ini ke atlas server (aset lain tidak disentuh)', 'Rebake ONLY this asset into the server atlas (other assets untouched)')
                          : L('Belum ada atlas server — jalankan Full Bake dulu sekali', 'No server atlas yet — run Full Bake once first')
                      }
                      className="w-7 shrink-0 flex items-center justify-center border-l border-[var(--ui-border)]/50 text-[#E6BA64] hover:bg-[#3A2714] disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <RefreshCw className={`w-3 h-3 ${isBakingThis ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Left (order-1 on desktop): multi-tab Chat / Image-to-Voxel — bisa disembunyikan & di-resize */}
        {!chatHidden && (
        <div
          className="relative lg:order-1 min-w-0 flex flex-col min-h-[420px] lg:min-h-0 border-t lg:border-t-0 lg:border-r border-[#594126] bg-[#171008]"
          onDragEnter={(e) => {
            if (leftTab !== 'image') return;
            e.preventDefault(); e.stopPropagation();
            imgDragDepth.current += 1;
            if (e.dataTransfer.types.includes('Files')) setImgDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault(); e.stopPropagation();
            imgDragDepth.current = Math.max(0, imgDragDepth.current - 1);
            if (imgDragDepth.current === 0) setImgDragging(false);
          }}
          onDragOver={(e) => { if (leftTab === 'image') { e.preventDefault(); e.stopPropagation(); } }}
          onDrop={(e) => {
            if (leftTab !== 'image') return;
            e.preventDefault(); e.stopPropagation();
            imgDragDepth.current = 0; setImgDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleImageBlob(file);
          }}
        >
          <div className="px-3 py-2 border-b border-[#594126] flex items-center gap-2 shrink-0 flex-wrap">
            <div className="flex items-center gap-1 bg-[#140D07] p-0.5 rounded-sm border border-[#594126]">
              <button type="button" onClick={() => { soundFX.playClick(); setLeftTab('chat'); }} className={`px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5 transition-colors ${leftTab === 'chat' ? 'bg-[#8F591E] text-[#FFF3D6] font-bold' : 'text-[#B6A489] hover:text-[#F5DFAD]'}`}>
                <MessageSquare className="w-3.5 h-3.5" /> {L('Chat', 'Chat')}
              </button>
              <button type="button" onClick={() => { soundFX.playClick(); setLeftTab('image'); }} className={`px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5 transition-colors ${leftTab === 'image' ? 'bg-[#8F591E] text-[#FFF3D6] font-bold' : 'text-[#B6A489] hover:text-[#F5DFAD]'}`}>
                <ImageIcon className="w-3.5 h-3.5" /> {L('Voxel from Image', 'Voxel from Image')}
              </button>
            </div>
            {leftTab === 'chat' && (
              <button
                onClick={() => setShowSettings((s) => !s)}
                className={`px-1.5 py-0.5 text-[10px] rounded-sm border shrink-0 ${
                  hasLlmConfig
                    ? 'bg-[#1F341D] border-[#7EE092]/50 text-[#A7F3B5]'
                    : 'bg-[#3A2714] border-[#E6BA64]/60 text-[#F5DFAD]'
                }`}
              >
                {hasLlmConfig ? 'LLM Siap' : L('Mode Instan', 'Instant Mode')}
              </button>
            )}
            <span className="flex-1" />
            {leftTab === 'chat' && (
              <div className="flex items-center gap-1 shrink-0">
                <button onClick={() => setShowChatGuide((g) => !g)} className="imperial-btn px-2 py-1 text-[10px] rounded-sm">
                  {showChatGuide ? L('Tutup Panduan', 'Hide Guide') : L('? Panduan', '? Guide')}
                </button>
                <button
                  onClick={() => {
                    setMessages([
                      {
                        id: uid(),
                        role: 'system',
                        at: Date.now(),
                        text: L('Riwayat prompt dibersihkan. Tulis tema baru untuk menyusun prompt agen eksternal.', 'Prompt history cleared. Describe a theme to craft an external-agent prompt.'),
                      },
                    ]);
                  }}
                  className="imperial-btn px-2 py-1 text-[10px] rounded-sm flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> {L('Bersihkan', 'Clear')}
                </button>
              </div>
            )}
            {leftTab === 'image' && (
              <span className="text-[10px] text-[#8F7C62] shrink-0">{L('Lepaskan gambar 2×4 di sini', 'Drop a 2×4 image here')}</span>
            )}
          </div>

          {leftTab === 'image' && (
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0">
              <input ref={imgInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void handleImageBlob(f); }} />
              <div
                onClick={() => imgInputRef.current?.click()}
                className={`rounded-sm border-2 border-dashed p-5 text-center cursor-pointer transition-colors ${imgDragging ? 'border-[#E6BA64] bg-[#3a2a16]' : 'border-[#594126] bg-[#140D07] hover:border-[#D4A13E]/60'}`}
              >
                {imgSourceUrl && <img src={imgSourceUrl} alt="" className="mx-auto mb-2 max-h-36 max-w-full rounded-sm border border-[#594126]" draggable={false} />}
                <div className="text-xs font-bold text-[#F5DFAD] flex items-center justify-center gap-1.5">
                  <Upload className="w-4 h-4 text-[#D4A13E]" /> {L('Klik / seret gambar 2×4 ke sini', 'Click / drop a 2×4 image here')}
                </div>
                <p className="text-[10px] text-[#8F7C62] mt-1">{L('Baris atas = gambar warna, baris bawah = warna segmentasi (kepala/badan/dll). 4 tampilan: depan · kanan · belakang · kiri.', 'Top row = albedo, bottom row = segmentation colors (head/torso/etc). 4 views: front · right · back · left.')}</p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-[11px]">
                <label className="block">
                  <span className="text-[#D6C5AA] font-bold block mb-1">{L('Tinggi (voxel)', 'Height (voxels)')}: {imgHeight}</span>
                  <input type="range" min={16} max={48} step={2} value={imgHeight} onChange={(e) => setImgHeight(Number(e.target.value))} className="w-full accent-[#D4A13E]" />
                </label>
                <label className="block">
                  <span className="text-[#D6C5AA] font-bold block mb-1">{L('Warna maks', 'Max colors')}: {imgColors}</span>
                  <input type="range" min={10} max={32} step={2} value={imgColors} onChange={(e) => setImgColors(Number(e.target.value))} className="w-full accent-[#D4A13E]" />
                </label>
                <label className="block">
                  <span className="text-[#D6C5AA] font-bold block mb-1">{L('Jenis aset', 'Asset kind')}</span>
                  <select value={imgKind} onChange={(e) => setImgKind(e.target.value as typeof imgKind)} className="w-full imperial-inset px-2 py-1.5 text-xs rounded-sm text-[#F5DFAD]">
                    <option value="character">{L('Karakter (humanoid)', 'Character (humanoid)')}</option>
                    <option value="prop">{L('Prop / bangunan / fauna (blob)', 'Prop / building / fauna (blob)')}</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-[#D6C5AA] font-bold block mb-1">{L('Pose', 'Pose')}</span>
                  <select value={imgPoseMode} onChange={(e) => setImgPoseMode(e.target.value as typeof imgPoseMode)} className="w-full imperial-inset px-2 py-1.5 text-xs rounded-sm text-[#F5DFAD]">
                    <option value="auto">{L('Otomatis', 'Auto')}</option>
                    <option value="tpose">T-Pose</option>
                    <option value="apose">A-Pose</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-[#D6C5AA] font-bold block mb-1">{L('Jenis senjata', 'Weapon type')}</span>
                  <select value={imgWeaponType} onChange={(e) => setImgWeaponType(e.target.value as typeof imgWeaponType)} className="w-full imperial-inset px-2 py-1.5 text-xs rounded-sm text-[#F5DFAD]">
                    <option value="auto">{L('Otomatis', 'Auto')}</option>
                    <option value="sword">{L('Pedang', 'Sword')}</option>
                    <option value="spear">{L('Tombak / polearm', 'Spear / polearm')}</option>
                    <option value="axe">{L('Kapak', 'Axe')}</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-[#D6C5AA] font-bold block mb-1">{L('Pegangan senjata', 'Weapon grip')}</span>
                  <select value={imgGrip} onChange={(e) => setImgGrip(e.target.value as WeaponGripMode)} className="w-full imperial-inset px-2 py-1.5 text-xs rounded-sm text-[#F5DFAD]">
                    <option value="forward">{L('Depan (pedang)', 'Forward (sword)')}</option>
                    <option value="spear">{L('Tombak', 'Spear')}</option>
                    <option value="upright">{L('Tegak', 'Upright')}</option>
                    <option value="side">{L('Samping mentah', 'Raw side')}</option>
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-[#D6C5AA]">
                <input type="checkbox" checked={imgSpin90} onChange={(e) => setImgSpin90(e.target.checked)} className="accent-[#D4A13E]" />
                {L('Putar pisau 90°', 'Spin blade 90°')}
              </label>
              <label className="flex items-center gap-2 text-[11px] text-[#D6C5AA]">
                <input type="checkbox" checked={imgUseOldAnims} onChange={(e) => setImgUseOldAnims(e.target.checked)} className="accent-[#D4A13E]" />
                {L('Skip animasi hasil generate — pakai animasi aset lama (slot ini)', 'Skip generated animation — reuse the old asset animations (this slot)')}
              </label>

              <div className="border-t border-[#2E2012] pt-2 space-y-2 text-[11px]">
                <div className="font-bold text-[#E6BA64]">{L('Fine-tune Posisi Senjata (terhadap pegangan)', 'Weapon position fine-tune (vs grip)')}</div>
                <label className="block">
                  <span className="text-[#D6C5AA] flex justify-between"><span>{L('Geser sepanjang senjata (Y)', 'Slide along weapon (Y)')}</span><span className="font-mono-num text-[#E6BA64]">{imgGripY.toFixed(1)}</span></span>
                  <input type="range" min={-8} max={8} step={0.5} value={imgGripY} onChange={(e) => setImgGripY(Number(e.target.value))} className="w-full accent-[#D4A13E]" />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[#D6C5AA] flex justify-between"><span>{L('Geser X', 'Slide X')}</span><span className="font-mono-num text-[#E6BA64]">{imgGripX.toFixed(1)}</span></span>
                    <input type="range" min={-4} max={4} step={0.5} value={imgGripX} onChange={(e) => setImgGripX(Number(e.target.value))} className="w-full accent-[#D4A13E]" />
                  </label>
                  <label className="block">
                    <span className="text-[#D6C5AA] flex justify-between"><span>{L('Geser Z', 'Slide Z')}</span><span className="font-mono-num text-[#E6BA64]">{imgGripZ.toFixed(1)}</span></span>
                    <input type="range" min={-4} max={4} step={0.5} value={imgGripZ} onChange={(e) => setImgGripZ(Number(e.target.value))} className="w-full accent-[#D4A13E]" />
                  </label>
                </div>
                <p className="text-[10px] text-[#8F7C62]">{L('Geser terlalu jauh bisa membuat senjata melayang — ubah lalu konversi/drop ulang atau klik Pakai Ini lagi.', 'Sliding too far can float the weapon — adjust then re-drop or click Use This again.')}</p>
              </div>

              <div className={`border rounded-sm p-2.5 space-y-2 ${imgPending ? 'border-[#54C77B]/60 bg-[#1D3520]' : 'border-[#47331F] bg-[#140D07]'}`}>
                  <p className={`text-[11px] ${imgPending ? 'text-[#CFFFD8]' : 'text-[#8F7C62]'}`}>
                    {imgPending
                      ? `✓ ${L('Hasil konversi siap (belum dimuat). Klik Gunakan Ini untuk memuat ke preview.', 'Converted result ready (not loaded yet). Click Use This to load into the preview.')}`
                      : L('Drop gambar 2×4 untuk konversi. Ubah parameter (tinggi/warna/pose/grip/fine-tune) — gambar yang sama otomatis di-trace ulang. Hasil tampil di preview tengah (di-zoom otomatis saat ada hasil; scroll untuk menggeser, roda mouse untuk zoom).', 'Drop a 2×4 image to convert. Changing any parameter (height/colors/pose/grip/fine-tune) re-traces the same image automatically. Results show in the center preview (auto-zoomed while a result exists; scroll to pan, mouse wheel to zoom).')}
                  </p>
                  <div className="flex gap-1.5 flex-wrap">
                    <button type="button" onClick={applyPendingImage} disabled={!imgPending} className="imperial-btn-primary px-2.5 py-1.5 text-[11px] rounded-sm font-bold flex items-center gap-1 disabled:opacity-40">
                      <Check className="w-3.5 h-3.5" /> {L('Gunakan Ini', 'Use This')}
                    </button>
                    <button type="button" onClick={revertImagePending} disabled={!imgPrePending} className="imperial-btn px-2.5 py-1.5 text-[11px] rounded-sm flex items-center gap-1 disabled:opacity-40" title={L('Kembalikan preview ke aset asli sebelum konversi ini', 'Restore the preview to the original asset before this conversion')}>
                      <Undo2 className="w-3.5 h-3.5" /> {L('Revert ke Asli', 'Revert to Original')}
                    </button>
                    <button type="button" onClick={() => { setImgPending(null); soundFX.playClick(); }} disabled={!imgPending} className="imperial-btn px-2.5 py-1.5 text-[11px] rounded-sm disabled:opacity-40">
                      {L('Buang Hasil', 'Discard Result')}
                    </button>
                  </div>
                </div>

            </div>
          )}

          {leftTab === 'chat' && (<>
          <div className="flex items-center gap-2 min-w-0 px-3 pt-1 shrink-0">
            <h2 className="font-display text-xs font-bold text-[#F5DFAD] flex items-center gap-1.5 truncate">
              <Sparkles className="w-3.5 h-3.5 text-[#D4A13E] shrink-0" />
              {L('Pembuat Prompt Agen Eksternal', 'External Agent Prompt Builder')}
            </h2>
          </div>

          {showChatGuide && (
            <div className="px-3 py-2 bg-[#22170D] border-b border-[#3b2a18] text-[10px] text-[#D6C5AA] space-y-1 shrink-0">
              <div className="font-bold text-[#F5DFAD]">{L('Alur Kerja Bersih (3 Langkah):', 'Clean Workflow (3 Steps):')}</div>
              <div>1. {L('Tulis konsep/nama tema yang diinginkan (mis. "saya ingin aset tema xxyyzz").', 'Type the theme you want (e.g. "I want a cyberpunk desert xxyyzz theme").')}</div>
              <div>2. {L('Klik Kirim (pakai LLM atau Prompt Instan tanpa API Key) → klik Salin Prompt.', 'Click Send (uses LLM or Instant Prompt without an API key) → click Copy Prompt.')}</div>
              <div>3. {L('Serahkan prompt ke agen AI eksternal (mengikuti VOXEL_ASSET_CONTRACT.md), lalu muat ulang tema di kanan & klik Bake Semua ke Server.', 'Paste prompt to an external AI agent (using VOXEL_ASSET_CONTRACT.md), then reload theme on the right & Bake All to Server.')}</div>
            </div>
          )}

          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0">
            {messages.map((m) => (
              <PromptChatBubble key={m.id} msg={m} lang={lang} />
            ))}
            {busy && (
              <div className="flex items-center gap-2 text-[12px] text-[#E6BA64]">
                <span className="animate-pulse">{L('Menyusun prompt tema untuk agen eksternal…', 'Drafting external-agent theme prompt…')}</span>
                <button onClick={() => abortRef.current?.abort()} className="imperial-btn px-2 py-1 text-[11px] rounded-sm flex items-center gap-1">
                  <X className="w-3 h-3" /> Stop
                </button>
              </div>
            )}
          </div>

          <div className="border-t border-[#594126] p-3 space-y-2 shrink-0">
            <div className="flex gap-1 flex-wrap">
              {[
                L('Saya ingin aset tema "xxyyzz" (lengkapi palet, 45 aset & proyektil)', 'I want theme "xxyyzz" (complete palette, 45 assets & projectiles)'),
                L('Perang Bajak Laut Abad 18 (pasukan bajak laut, meriam & pelabuhan)', '18th Century Pirate War (buccaneers, cannons & harbor)'),
                L('Perang Luar Angkasa Cyber Samurai (pedang laser, neon & mech)', 'Space Cyber Samurai War (laser blades, neon & mechs)'),
              ].map((promptTxt) => (
                <button
                  key={promptTxt}
                  onClick={() => setInput(promptTxt)}
                  className="px-2 py-0.5 text-[10px] rounded-sm bg-[#251A10] hover:bg-[#352617] border border-[#594126] text-[#D6C5AA] text-left"
                >
                  + {promptTxt}
                </button>
              ))}
            </div>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendPromptRequest(); } }}
              rows={3}
              placeholder={L('Ketik tema yang diinginkan… mis. saya ingin aset tema "Perang Kerajaan Gurun Pasir Abad 21" dengan laser & kendaraan tempur.', 'Describe the theme you want… e.g. I want a "21st-Century Desert Warfare" theme with laser troops & armored vehicles.')}
              className="w-full imperial-inset px-3 py-2 text-xs rounded-sm resize-none leading-relaxed"
            />
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => void sendPromptRequest(undefined, true)}
                disabled={busy || !input.trim()}
                className="imperial-btn px-2.5 py-2 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-40"
                title={L('Langsung susun prompt kontrak tanpa memanggil API LLM', 'Generate contract prompt offline without calling an LLM API')}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#D4A13E]" /> {L('Prompt Instan', 'Instant Prompt')}
              </button>
              <span className="text-[10px] text-[#8F7C62] flex-1">
                {hasLlmConfig
                  ? L('Enter: susun via LLM · Shift+Enter: baris baru', 'Enter: draft via LLM · Shift+Enter: newline')
                  : L('Belum ada API Key: Kirim otomatis memakai Prompt Instan', 'No API Key needed: Send automatically uses Instant Prompt')}
              </span>
              <button onClick={() => void sendPromptRequest()} disabled={busy || !input.trim()} className="imperial-btn-primary px-4 py-2 text-xs rounded-sm font-display font-bold flex items-center gap-1.5 disabled:opacity-40">
                <Send className="w-3.5 h-3.5" /> {L('Kirim', 'Send')}
              </button>
            </div>
          </div>
          </>)}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={L('Ubah lebar panel chat', 'Resize chat panel')}
            title={L('Tarik untuk mengubah lebar panel chat', 'Drag to resize chat panel')}
            onPointerDown={(e) => {
              e.preventDefault();
              chatResizingRef.current = true;
              try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
            }}
            onPointerMove={(e) => {
              if (!chatResizingRef.current) return;
              const rect = studioGridRef.current?.getBoundingClientRect();
              if (!rect) return;
              const maxW = Math.max(260, Math.min(760, rect.width - 560));
              const next = Math.max(220, Math.min(maxW, e.clientX - rect.left));
              setChatWidth(next);
            }}
            onPointerUp={(e) => {
              chatResizingRef.current = false;
              try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch {}
            }}
            onPointerCancel={() => { chatResizingRef.current = false; }}
            className="hidden lg:block absolute top-0 -right-[3px] bottom-0 w-1.5 cursor-col-resize z-20 rounded-full hover:bg-[#D4A13E]/50 active:bg-[#D4A13E] transition-colors"
            style={{ touchAction: 'none' }}
          />
        </div>
        )}
      </div>
      )}
      {showTextEditor && (
        <ThemeTextEditorModal
          themeId={selectedThemeId}
          themeName={themes.find((t) => t.id === selectedThemeId)?.name ?? selectedThemeId}
          initialConfig={themeTextConfig}
          lang={lang}
          onSave={async (nextConfig) => {
            setThemeTextConfig(nextConfig);
            await saveServerVoxelThemeTextConfig(selectedThemeId, nextConfig);
            pushSystem(`${L('Teks UI tema tersimpan untuk', 'Theme UI texts saved for')} "${selectedThemeId}".`);
          }}
          onClose={() => setShowTextEditor(false)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- subcomponents

function PromptChatBubble({ msg, lang }: { msg: PromptChatMessage; lang: LanguageMode }) {
  const [copied, setCopied] = useState(false);

  if (msg.role === 'system') {
    return (
      <div className={`text-[11px] border-l-2 pl-2.5 py-0.5 ${msg.isError ? 'border-[#B84A38] text-[#F0A698]' : 'border-[#594126] text-[#A68F6E] italic'}`}>
        <span>{msg.text}</span>
      </div>
    );
  }
  if (msg.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[88%] bg-[#3a2a16] border border-[#8c6a3f] rounded-sm px-3 py-2 text-xs leading-relaxed">
          <p className="whitespace-pre-wrap break-words">{msg.text}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex justify-start">
      <div className="w-full max-w-[95%] bg-[#241a11] border border-[#594126] rounded-sm px-3 py-2.5 text-xs leading-relaxed space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#3b2a18] pb-1.5">
          <span className="font-bold text-[#F5DFAD] flex items-center gap-1.5 text-[11px]">
            <Sparkles className="w-3.5 h-3.5 text-[#D4A13E]" />
            {lang === 'en' ? 'Prompt Ready for External Agent' : 'Prompt Siap untuk Agen Eksternal'}
          </span>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(msg.text);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="imperial-btn-primary px-2.5 py-1 text-[10px] rounded-sm flex items-center gap-1 font-bold"
          >
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? (lang === 'en' ? 'Copied' : 'Tersalin') : (lang === 'en' ? 'Copy Prompt' : 'Salin Prompt')}</span>
          </button>
        </div>
        <pre className="text-[11px] text-[#E9DAC0] whitespace-pre-wrap break-words font-sans leading-relaxed max-h-80 overflow-y-auto">
          {msg.text}
        </pre>
      </div>
    </div>
  );
}
