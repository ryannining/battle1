import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Castle,
  Check,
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
  Music,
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
  X,
} from 'lucide-react';
import { FortressEditorView } from './FortressEditorView';
import ThemeTextEditorModal from './ThemeTextEditorModal';
import { OfficerPortrait } from './HistoricalArt';
import { CAMPAIGN_PACKS } from '../data/campaigns';
import { resolveThemeFactionsAndActors } from '../lib/voxelPortrait';
import {
  bakeDefaultThemeAtlas,
  bakeSpritesheetNative,
  buildAssetById,
  buildSampleCharacter,
  chatVoxelLLM,
  collapseVoxelCharacter,
  fetchLlmModels,
  getCollapseKindForRegistryId,
  inferKind,
  repairCharacter,
  validateCharacter,
} from '../engine/voxel';
import type {
  VoxelBakeSettings,
  VoxelCharacter,
  VoxelLibraryEntry,
  LlmSettings,
} from '../types/voxel';
import { applyImageWeaponGrip, reconstruct2x4ImageToVoxelCharacter, type WeaponGripMode } from '../lib/imageToVoxel';
import type { FortressMapData, LanguageMode } from '../types/game';
import { DEFAULT_VOXEL_BAKE_SETTINGS, VOXEL_8_ANGLES, normalizeVoxelBakeSettings } from '../types/voxel';
import { VOXEL_ASSET_REGISTRY, VOXEL_REGISTRY_BY_ID, resolveRegistryId } from '../data/voxelAssetRegistry';
import {
  soundFX,
  type ThemeMusicPack,
  type ThemeMusicSlot,
  type ThemeSfxPack,
  type ThemeSfxSlot,
} from '../lib/audio';
import {
  activateServerVoxelTheme,
  fetchServerVoxelTheme,
  listServerVoxelThemes,
  readLocalThemeBakeSettings,
  applyThemeUiTheme,
  readLocalThemeTextConfig,
  saveServerVoxelTheme,
  saveServerVoxelThemeAtlas,
  saveServerVoxelThemeBakeSettings,
  saveServerVoxelThemeTextConfig,
  slugifyThemeId,
  writeLocalThemeBakeSettings,
  type ThemeFactionActor,
  type VoxelThemeSummary,
  type VoxelThemeTextConfig,
} from '../lib/voxelThemes';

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
   - Animasi FK (\`"rig": "fk"\` / \`"parent"\` / \`animPreset\`) + klip wajib \`idle\`, \`walk\`, \`attack\`, \`death\`.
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
    `3. Rancang seluruh **${VOXEL_ASSET_REGISTRY.length} aset** memakai primitif \`ops\` (\`box\`, \`ellip\`, \`cyl\`, \`line\`, \`polyline\`, \`pt\`), palet khas tema **"${clean}"**, dan hirarki \`"rig": "fk"\` / \`"parent"\` / \`animPreset\` dengan klip wajib (\`idle\`, \`walk\`, \`attack\`, \`death\`).`,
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

  const [previewAnim, setPreviewAnim] = useState('idle');
  const [previewDamageState, setPreviewDamageState] = useState<'intact' | 'breached'>('intact');
  const [dir8, setDir8] = useState<number>(0);
  const [playing, setPlaying] = useState(true);
  const [shadow, setShadow] = useState(true);
  const [previewBg, setPreviewBg] = useState<'checker' | 'dark' | 'light'>('light');
  const [previewZoomPct, setPreviewZoomPct] = useState<number>(400);
  const [displayTime, setDisplayTime] = useState(0);
  const previewBoxRef = useRef<HTMLDivElement | null>(null);
  const previewDragRef = useRef<{ active: boolean; x: number; y: number; sl: number; st: number }>({
    active: false, x: 0, y: 0, sl: 0, st: 0,
  });

  const [bakeSettings, setBakeSettings] = useState<VoxelBakeSettings>(() =>
    normalizeVoxelBakeSettings(readLocalThemeBakeSettings(initialThemeId ?? 'default')),
  );
  const [bakeSaveBusy, setBakeSaveBusy] = useState(false);
  const [lightingBaseline, setLightingBaseline] = useState<LightingSnapshot | null>(() =>
    readLightingBaseline(initialThemeId ?? 'default'),
  );

  const [settingTab, setSettingTab] = useState<'lighting' | 'ruin'>('lighting');
  const [showChatGuide, setShowChatGuide] = useState(true);
  const [themes, setThemes] = useState<VoxelThemeSummary[]>([{ id: 'default', name: 'Default', updatedAt: 0, entryCount: VOXEL_ASSET_REGISTRY.length, builtin: true }]);
  const [activeThemeId, setActiveThemeId] = useState<string>(initialThemeId ?? 'default');
  const [selectedThemeId, setSelectedThemeId] = useState<string>(initialThemeId ?? 'default');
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
  const timeRef = useRef(0);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const currentKind = inferKind(current);
  const validation = useMemo(() => validateCharacter(current, inferKind(current)), [current]);
  const animNames = useMemo(() => Object.keys(current.animations ?? {}), [current]);
  const activeAnim = animNames.includes(previewAnim) ? previewAnim : (animNames[0] ?? 'idle');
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
        selectedSlotDef.id === 'siege.heavy_artillery' ||
        selectedSlotDef.id === 'siege.direct_artillery'),
  );
  const showBreachedPreview = supportsBreachedPreview && previewDamageState === 'breached';
  const collapseKind = getCollapseKindForRegistryId(canonicalSelectedSlot);
  const previewCharacter = useMemo(
    () =>
      showBreachedPreview
        ? collapseVoxelCharacter(current, { kind: collapseKind, bakeSettings })
        : current,
    [showBreachedPreview, current, collapseKind, bakeSettings],
  );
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

  // Bake exact game-resolution sprite frames (pxPerVoxel = 1.0 + global bakeSettings)
  // Memoized separately from zoom so slider/wheel zoom runs at zero CPU cost.
  const bakedPreview = useMemo(() => {
    // Image tab preview: bake the pending conversion without touching `current`.
    const targetAnim = showBreachedPreview ? 'idle' : activeAnim;
    const previewSource = previewCharacter; // pending image result only enters preview on Use This
    const clip = previewSource.animations?.[targetAnim];
    const dur = showBreachedPreview ? 0 : (clip?.duration ?? 0);
    const hasBlink = Boolean(
      previewSource.lights && Object.values(previewSource.lights).some((l) => Boolean(l?.blink)),
    );
    const cols = showBreachedPreview
      ? 1
      : dur > 0.01
        ? selectedSlotDef?.kind === 'tree' || hasBlink
          ? 4
          : 2
        : 1;
    const useShadow = showBreachedPreview ? true : shadow;

    const modeTag = showBreachedPreview
      ? `b:${collapseKind}:${bakeSettings.ruinHeightRatio},${bakeSettings.wallRuinHeightRatio},${bakeSettings.ruinSpread},${bakeSettings.ruinScorch}`
      : 'i';
    const cacheKey = `${modeTag}|${targetAnim}|${dir8}|${useShadow ? 1 : 0}|${cols}|${bakeSettings.sunIntensity},${bakeSettings.ambientIntensity},${bakeSettings.aoRays},${bakeSettings.shareSkyVis ? 1 : 0},${bakeSettings.maxSupersample},${bakeSettings.sharpen ? 1 : 0},${bakeSettings.gamma},${bakeSettings.sunAzimuth},${bakeSettings.sunElevation}`;
    let charMap = previewBakeCacheRef.current.get(previewSource);
    const hit = charMap?.get(cacheKey);
    if (hit) return hit;

    const bakedNative = bakeSpritesheetNative(previewCharacter, {
      angles: [dir8],
      anims: [targetAnim],
      framesPerClip: cols,
      pxPerVoxel: 1.0,
      groundShadow: useShadow,
      bakeSettings,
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
  }, [current, previewCharacter, showBreachedPreview, collapseKind, activeAnim, dir8, shadow, bakeSettings, selectedSlotDef]);

  const zoomScale = (imgPending ? 800 : previewZoomPct) / 400; // pending image: preview zoomed in to judge weapon grip
  const zoomedDrawW = Math.max(1, Math.round(bakedPreview.cw * zoomScale));
  const zoomedDrawH = Math.max(1, Math.round(bakedPreview.ch * zoomScale));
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
    const { frames, dur } = bakedPreview;

    const bakedFrames: HTMLCanvasElement[] = frames.map((fr) => {
      const fc = document.createElement('canvas');
      fc.width = W;
      fc.height = H;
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
        fctx.drawImage(bakedPreview.canvas, fr.x, fr.y, fr.w, fr.h, ox, oy, dw, dh);
      }
      return fc;
    });

    let lastDrawnIdx = -1;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (playingRef.current && dur > 0.01) timeRef.current += dt;
      const idx =
        bakedFrames.length > 1 && dur > 0.01
          ? Math.min(
              bakedFrames.length - 1,
              Math.floor((((timeRef.current % dur) + dur) % dur / dur) * bakedFrames.length),
            )
          : 0;
      const canvas = canvasRef.current;
      if (canvas && idx !== lastDrawnIdx) {
        if (canvas.width !== W || canvas.height !== H) {
          canvas.width = W;
          canvas.height = H;
        }
        const ctx = canvas.getContext('2d');
        if (ctx && bakedFrames[idx]) {
          ctx.imageSmoothingEnabled = false;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(bakedFrames[idx], 0, 0);
          lastDrawnIdx = idx;
        }
      }
      setDisplayTime((prev) => (Math.abs(prev - timeRef.current) > 0.04 ? timeRef.current % 1000 : prev));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [bakedPreview, zoomScale, previewCanvasW, previewCanvasH]);

  const pushSystem = useCallback((text: string, isError = false) => {
    setMessages((prev) => [...prev, { id: uid(), role: 'system', text, at: Date.now(), isError }]);
  }, []);

  const applyCharacter = useCallback((char: VoxelCharacter, note?: string) => {
    setCurrent(char);
    setAssetNameDraft((prev) => prev || char.name || '');
    if (note) pushSystem(note);
    timeRef.current = 0;
  }, [pushSystem]);

  // Paste a voxel asset JSON (or a theme file with `entries[].character`) straight into the preview.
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
      const container = parsed as {
        character?: unknown;
        entries?: Array<{ character?: unknown }>;
      } | null;
      const candidate =
        (Array.isArray(parsed) ? (parsed[0] as { character?: unknown } | undefined)?.character : undefined) ??
        container?.character ??
        (Array.isArray(container?.entries) ? container.entries[0]?.character : undefined) ??
        parsed;
      const kind = inferKind(candidate as VoxelCharacter);
      const { character, fixes } = repairCharacter(candidate, kind);
      if (!character) {
        flashPasteNotice(
          `${L('JSON bukan aset voxel valid', 'JSON is not a valid voxel asset')}: ${fixes.join(', ') || '—'}`,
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
  }, [applyCharacter, current, flashPasteNotice, lang]);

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
      const armZ = (built as any)?.animations?.idle?.tracks?.armR?.[0]?.[1]?.[2];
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
        setPreviewAnim('idle');
        return;
      }
      const builtin = buildAssetById(targetId);
      const def = VOXEL_REGISTRY_BY_ID[targetId];
      if (builtin && def) {
        setSlotChoice(def.id);
        applyCharacter(builtin);
        setPreviewAnim('idle');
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
    setPreviewAnim('idle');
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

  const loadThemeEntries = useCallback(async (themeId: string) => {
    setThemeBusy(true);
    setServerError('');
    try {
      const data = await fetchServerVoxelTheme(themeId);
      const nextEntries = data.entries ?? [];
      setLibrary(nextEntries);
      setThemeTextConfig(data.textConfig ?? readLocalThemeTextConfig(themeId) ?? {});
      setThemeMusic(data.music);
      setThemeSfx(data.sfx);
      setThemeFactions(data.factions);
      applyThemeUiTheme(data.uiTheme, data.terrainPalette);
      soundFX.setThemeAudio(data.music ?? null, data.sfx ?? null, themeId);
      setPlayingMusicSlot(null);
      setBakeSettings(normalizeVoxelBakeSettings(data.bakeSettings ?? data.textConfig?.bakeSettings ?? readLocalThemeBakeSettings(themeId)));
      setSelectedThemeId(themeId);
      syncPreviewToTheme(nextEntries, slotChoiceRef.current);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setThemeBusy(false);
    }
  }, [syncPreviewToTheme]);

  const refreshServerThemes = useCallback(async (preferThemeId?: string) => {
    setThemeBusy(true);
    setServerError('');
    try {
      const res = await listServerVoxelThemes();
      setThemes(res.themes);
      setActiveThemeId(res.activeThemeId);
      onThemeChanged?.(res.activeThemeId);
      const target = preferThemeId && res.themes.some((t) => t.id === preferThemeId)
        ? preferThemeId
        : res.activeThemeId;
      setSelectedThemeId(target);
      const data = await fetchServerVoxelTheme(target);
      const nextEntries = data.entries ?? [];
      setLibrary(nextEntries);
      setThemeTextConfig(data.textConfig ?? readLocalThemeTextConfig(target) ?? {});
      setThemeMusic(data.music);
      setThemeSfx(data.sfx);
      setThemeFactions(data.factions);
      applyThemeUiTheme(data.uiTheme, data.terrainPalette);
      soundFX.setThemeAudio(data.music ?? null, data.sfx ?? null, target);
      setPlayingMusicSlot(null);
      setBakeSettings(normalizeVoxelBakeSettings(data.bakeSettings ?? data.textConfig?.bakeSettings ?? readLocalThemeBakeSettings(target)));
      syncPreviewToTheme(nextEntries, slotChoiceRef.current);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
      setLibrary(readLegacyLocalLibrary());
    } finally {
      setThemeBusy(false);
    }
  }, [onThemeChanged, syncPreviewToTheme]);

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
        activate: false,
      });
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
  }, [bakeSettings, current, flashPasteNotice, lang, library, refreshServerThemes, selectedThemeId, slotChoice, themes]);

  const activateSelectedTheme = async () => {
    setThemeBusy(true);
    setServerError('');
    try {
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

  const updateBakeSetting = <K extends keyof VoxelBakeSettings>(key: K, value: VoxelBakeSettings[K]) => {
    setBakeSettings((prev) => {
      const next = normalizeVoxelBakeSettings({ ...prev, [key]: value });
      writeLocalThemeBakeSettings(selectedThemeId, next);
      return next;
    });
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
    try {
      const normalized = normalizeVoxelBakeSettings(bakeSettings);
      const saved = await saveServerVoxelThemeBakeSettings(selectedThemeId, normalized, themeTextConfig);
      if (saved.usedTextFallback) {
        setThemeTextConfig((prev) => ({ ...prev, bakeSettings: normalized }));
      }
      setBakeSettings(normalized);
      pushSystem(
        `${L('Setting lighting & bake disimpan ke tema', 'Lighting & bake settings saved to theme')} "${selectedThemeName}" (${selectedThemeId}).`,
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
  const bakeAndPublishServerAtlas = async (alsoDownloadLocal: boolean, fullBake = false) => {
    if (exportingAtlas) return;
    setExportingAtlas(true);
    setServerError('');
    setAtlasBakeStatus(`0/${VOXEL_ASSET_REGISTRY.length}`);
    try {
      const normalizedBake = normalizeVoxelBakeSettings(bakeSettings);
      let syncUpdatedAt: number | undefined;
      try {
        const savedMeta = await saveServerVoxelThemeBakeSettings(selectedThemeId, normalizedBake, themeTextConfig);
        syncUpdatedAt = savedMeta.updatedAt;
        if (savedMeta.usedTextFallback) {
          setThemeTextConfig((prev) => ({ ...prev, bakeSettings: normalizedBake }));
        }
      } catch (err) {
        console.warn('[bake] gagal menyimpan bakeSettings sebelum bake atlas:', err);
      }
      const { canvas, depthCanvas, manifest, stats } = await bakeDefaultThemeAtlas(
        1.0,
        library,
        (done, total, id) => {
          setAtlasBakeStatus(`${done}/${total} · ${id}`);
        },
        normalizedBake,
        syncUpdatedAt,
        { fullBake, cacheScope: selectedThemeId },
      );
      const nextBaseline = fullBake || !lightingBaseline
        ? writeLightingBaseline(selectedThemeId, normalizedBake)
        : lightingBaseline;
      setLightingBaseline(nextBaseline);
      const pngDataUrl = canvas.toDataURL('image/png');
      const depthDataUrl = depthCanvas ? depthCanvas.toDataURL('image/png') : undefined;
      if (alsoDownloadLocal) {
        download(pngDataUrl, `${selectedThemeId}-atlas.png`);
        if (depthDataUrl) download(depthDataUrl, `${selectedThemeId}-atlas.depth.png`);
        downloadText(JSON.stringify(manifest, null, 2), `${selectedThemeId}-atlas.json`);
      } else {
        await saveServerVoxelThemeAtlas(selectedThemeId, {
          manifest,
          pngDataUrl,
          depthDataUrl,
          activate: true,
        });
        await refreshServerThemes(selectedThemeId);
      }
      const totalBreached = VOXEL_ASSET_REGISTRY.filter(
        (d) => d.gameSlot.kind === 'structure' || d.id === 'siege.heavy_artillery' || d.id === 'siege.direct_artillery',
      ).length;
      pushSystem(
        alsoDownloadLocal
          ? L(`Atlas 4096×4096 (ppv=${manifest.ppv}, semua aset & versi hancur) diunduh (PNG+JSON). ${stats.baked} dibake, ${stats.cached} dari cache.`, `4096×4096 atlas (ppv=${manifest.ppv}, all assets + breached ruins) downloaded (PNG+JSON). ${stats.baked} baked, ${stats.cached} from cache.`)
          : `${L('Atlas 4096×4096 dibake ke server & diaktifkan untuk tema', '4096×4096 atlas baked to server & activated for theme')} "${selectedThemeName}" (${selectedThemeId}, ppv=${manifest.ppv}, ${manifest.registryIds.length}/${VOXEL_ASSET_REGISTRY.length} ${L('aset', 'assets')} + ${totalBreached} ${L('reruntuhan', 'breached ruins')}, ${stats.baked} ${L('dibake', 'baked')} / ${stats.cached} ${L('cache', 'cached')}).`,
      );
      soundFX.playHorn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setServerError(`${L('Bake atlas gagal', 'Atlas bake failed')}: ${msg}`);
      pushSystem(`${L('Bake atlas gagal', 'Atlas bake failed')}: ${msg}`, true);
    } finally {
      setExportingAtlas(false);
      setAtlasBakeStatus('');
    }
  };

  const downloadBakedOrBakeAtlas = async () => {
    if (exportingAtlas) return;
    if (isServerAtlasReady) {
      try {
        const [pngRes, jsonRes] = await Promise.all([
          fetch(`/api/voxel-themes/${encodeURIComponent(selectedThemeId)}/atlas.png`),
          fetch(`/api/voxel-themes/${encodeURIComponent(selectedThemeId)}/atlas.json`),
        ]);
        if (pngRes.ok && jsonRes.ok) {
          const [pngBlob, jsonText] = await Promise.all([pngRes.blob(), jsonRes.text()]);
          const pngUrl = URL.createObjectURL(pngBlob);
          download(pngUrl, `${selectedThemeId}-atlas.png`);
          setTimeout(() => URL.revokeObjectURL(pngUrl), 4000);
          downloadText(jsonText, `${selectedThemeId}-atlas.json`);
          pushSystem(
            `${L('Atlas server sudah tersedia — langsung diunduh', 'Server atlas is already baked — downloaded directly')} (${selectedThemeId}-atlas.png/.json).`,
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
    : { background: previewBg === 'dark' ? '#14100b' : '#e8dcc3' };

  return (
    <div className="w-full h-full flex flex-col bg-[#1A130D] text-[#EDE0C8]">
      {/* Header: User chooses Theme at the very top first, then switches tabs */}
      <header className="flex items-center justify-between gap-2.5 border-b border-[#594126] bg-[#1D150E] px-3.5 py-2 shrink-0 flex-wrap">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button onClick={() => { soundFX.playClick(); onBack(); }} className="imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5">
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
      <div className="flex-1 min-h-0 grid lg:grid-cols-12">
        {/* Center (order-2 on desktop): compact settings above + preview */}
        <div className="lg:col-span-5 lg:order-2 overflow-y-auto p-2.5 space-y-2 min-h-0">
          {/* Compact Global Lighting & Ruin Tuning (ABOVE Preview so changes are visible immediately without scrolling) */}
          <section className="imperial-panel p-2.5 rounded-sm space-y-1.5 text-[10px]">
            <div className="flex items-center justify-between gap-1.5 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-display text-xs font-bold text-[#F5DFAD] flex items-center gap-1">
                  <Settings2 className="w-3.5 h-3.5 text-[#D4A13E]" />
                  {L('Global Setting', 'Global Settings')}
                </span>
                <div className="flex items-center gap-0.5 rounded-sm bg-[#140D07] p-0.5 border border-[#4A3620]">
                  <button
                    type="button"
                    onClick={() => setSettingTab('lighting')}
                    className={`px-2 py-0.5 text-[10px] rounded-sm ${settingTab === 'lighting' ? 'imperial-btn-primary font-bold' : 'text-[#B6A489] hover:text-[#F5DFAD]'}`}
                  >
                    {L('Lighting & Bake', 'Lighting & Bake')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingTab('ruin')}
                    className={`px-2 py-0.5 text-[10px] rounded-sm ${settingTab === 'ruin' ? 'bg-[#8F2D22] border border-[#E87A6B]/60 text-[#FFE8E4] font-bold' : 'text-[#D89A8E] hover:text-[#FFE0D8]'}`}
                  >
                    {L('Tuning Hancur', 'Ruins Tuning')}
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const def = { ...DEFAULT_VOXEL_BAKE_SETTINGS };
                    setBakeSettings(def);
                    writeLocalThemeBakeSettings(selectedThemeId, def);
                  }}
                  className="imperial-btn px-1.5 py-0.5 text-[10px] rounded-sm"
                >
                  {L('Reset', 'Reset')}
                </button>
                <button
                  type="button"
                  onClick={() => void saveBakeSettingsToTheme()}
                  disabled={bakeSaveBusy || themeBusy}
                  className="imperial-btn-primary px-2 py-0.5 text-[10px] rounded-sm flex items-center gap-1 disabled:opacity-50 font-bold"
                >
                  <Save className="w-3 h-3" />
                  <span>{bakeSaveBusy ? L('Simpan…', 'Saving…') : L(`Simpan (${selectedThemeName})`, `Save (${selectedThemeName})`)}</span>
                </button>
              </div>
            </div>

            {settingTab === 'lighting' ? (
              <div className="border border-[#47331F] bg-[#160F09] rounded-sm p-2 space-y-1.5">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-2.5 gap-y-1">
                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA]">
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
                      className="w-full h-3 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA]">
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
                      className="w-full h-3 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA]">
                      <span>{L('Ray AO', 'AO Rays')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{bakeSettings.aoRays}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={16}
                      step={1}
                      value={bakeSettings.aoRays}
                      onChange={(e) => updateBakeSetting('aoRays', Number(e.target.value))}
                      className="w-full h-3 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="flex items-start gap-1 text-[#D6C5AA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bakeSettings.shareSkyVis}
                      onChange={(e) => updateBakeSetting('shareSkyVis', e.target.checked)}
                      className="accent-[#D4A13E] mt-0.5"
                    />
                    <span>
                      {L('Cache AO (1× untuk 8 arah)', 'Cache AO (1× for 8 directions)')}
                      <span className="block text-[10px] text-[#9C8B74]">
                        {L('Mati = hitung ulang ray AO per arah seperti dulu (lebih lambat, hasil sama).', 'Off = re-trace AO rays per direction like before (slower, same result).')}
                      </span>
                    </span>
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA]">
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
                      className="w-full h-3 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA]">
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
                      className="w-full h-3 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA]">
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
                      className="w-full h-3 accent-[#D4A13E]"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-[#2E2012]">
                  <label className="flex items-center gap-1.5 text-[#D6C5AA]">
                    <span>{L('Downsample:', 'Downsample:')}</span>
                    <select
                      value={bakeSettings.maxSupersample}
                      onChange={(e) => updateBakeSetting('maxSupersample', Number(e.target.value))}
                      className="imperial-inset px-1.5 py-0.5 text-[10px] rounded-sm font-mono-num"
                    >
                      <option value={1}>1× ({L('Tercepat', 'Fastest')})</option>
                      <option value={2}>2× (AA {L('Cepat', 'Fast')})</option>
                      <option value={3}>3× ({L('Standar', 'Standard')})</option>
                      <option value={4}>4× (Max AA)</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1 text-[#D6C5AA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bakeSettings.sharpen}
                      onChange={(e) => updateBakeSetting('sharpen', e.target.checked)}
                      className="accent-[#D4A13E]"
                    />
                    <span>{L('Sharpen', 'Sharpen')}</span>
                  </label>
                </div>
              </div>
            ) : (
              <div className="border border-[#47331F] bg-[#160F09] rounded-sm p-2 space-y-1.5">
                <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA]">
                      <span>{L('Tinggi Bangunan', 'Building Height')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{Math.round(bakeSettings.ruinHeightRatio * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.12}
                      max={0.75}
                      step={0.02}
                      value={bakeSettings.ruinHeightRatio}
                      onChange={(e) => updateBakeSetting('ruinHeightRatio', Number(e.target.value))}
                      className="w-full h-3 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA]">
                      <span>{L('Tinggi Tembok/Gerbang', 'Wall/Gate Height')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{Math.round(bakeSettings.wallRuinHeightRatio * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.08}
                      max={0.60}
                      step={0.02}
                      value={bakeSettings.wallRuinHeightRatio}
                      onChange={(e) => updateBakeSetting('wallRuinHeightRatio', Number(e.target.value))}
                      className="w-full h-3 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA]">
                      <span>{L('Sebaran Puing', 'Rubble Spread')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{Math.round(bakeSettings.ruinSpread * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={0.40}
                      step={0.01}
                      value={bakeSettings.ruinSpread}
                      onChange={(e) => updateBakeSetting('ruinSpread', Number(e.target.value))}
                      className="w-full h-3 accent-[#D4A13E]"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[#D6C5AA]">
                      <span>{L('Intensitas Gosong', 'Scorch / Char')}</span>
                      <span className="font-mono-num text-[#E6BA64]">{Math.round(bakeSettings.ruinScorch * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={bakeSettings.ruinScorch}
                      onChange={(e) => updateBakeSetting('ruinScorch', Number(e.target.value))}
                      className="w-full h-3 accent-[#D4A13E]"
                    />
                  </label>
                </div>
              </div>
            )}
          </section>

          {/* Preview */}
          <section className="imperial-panel p-3 rounded-sm space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <label className="text-[11px] font-bold text-[#E6BA64] shrink-0" htmlFor="asset-name-input">{L('Nama aset:', 'Asset name:')}</label>
              <input
                id="asset-name-input"
                value={assetNameDraft}
                onChange={(e) => {
                  const v = e.target.value;
                  setAssetNameDraft(v);
                  if (v.trim()) setCurrent((prev) => ({ ...prev, name: v }));
                }}
                placeholder={L('mis. Spearman Majapahit Baru', 'e.g. New Majapahit Spearman')}
                className="imperial-inset px-2 py-1 text-xs rounded-sm text-[#F5DFAD] min-w-[200px] flex-1 max-w-[320px]"
              />
              <span className="text-[10px] text-[#8F7C62]">{L('tersimpan saat Apply ke Tema', 'saved on Apply to Theme')}</span>
            </div>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="font-display text-xs sm:text-sm font-bold text-[#F5DFAD] flex items-center gap-1.5">
                <Box className="w-4 h-4 text-[#D4A13E]" />
                <span>{L('Preview Bake (1px/voxel)', 'Baked Preview (1px/voxel)')}</span>
                <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded-sm bg-[#241A11] border border-[#594126] text-[#E6BA64]">
                  {slotChoice !== 'none' ? slotChoice : (current.name ?? 'Voxel')} · {bakedPreview.cw}×{bakedPreview.ch}px ({bakedPreview.cols}f · {previewZoomPct}%)
                </span>
              </h2>
              <div className="flex gap-1.5 flex-wrap items-center">
                {supportsBreachedPreview && (
                  <div className="flex items-center gap-0.5 rounded-sm bg-[#160F09] p-0.5 border border-[#594126] mr-1">
                    <button
                      type="button"
                      onClick={() => setPreviewDamageState('intact')}
                      className={`px-2 py-0.5 text-[11px] rounded-sm ${!showBreachedPreview ? 'imperial-btn-primary font-bold' : 'text-[#B6A489] hover:text-[#F5DFAD]'}`}
                    >
                      {L('Utuh', 'Intact')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewDamageState('breached');
                        setSettingTab('ruin');
                      }}
                      className={`px-2 py-0.5 text-[11px] rounded-sm ${showBreachedPreview ? 'bg-[#8F2D22] border border-[#E87A6B]/70 text-[#FFE8E4] font-bold' : 'text-[#D89A8E] hover:text-[#FFE0D8]'}`}
                    >
                      {L('Versi Hancur', 'Breached')}
                    </button>
                  </div>
                )}
                {!showBreachedPreview && animNames.map((a) => (
                  <button key={a} onClick={() => { setPreviewAnim(a); timeRef.current = 0; }} className={`px-2 py-0.5 text-[11px] rounded-sm ${a === activeAnim ? 'imperial-btn-primary' : 'imperial-btn'}`}>{a}</button>
                ))}
              </div>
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
              className="imperial-inset rounded-sm p-2 h-[380px] overflow-auto flex select-none cursor-grab active:cursor-grabbing"
              style={checkerStyle}
              title={L('Scroll mouse untuk zoom, drag untuk geser', 'Scroll mouse wheel to zoom, drag to pan')}
            >
              <canvas
                ref={canvasRef}
                width={previewCanvasW}
                height={previewCanvasH}
                style={{
                  width: previewCanvasW,
                  height: previewCanvasH,
                  margin: 'auto',
                  flexShrink: 0,
                  imageRendering: previewZoomPct >= 400 ? 'pixelated' : 'auto',
                }}
                className="block pixel-canvas"
              />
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
                    const boxH = (previewBoxRef.current?.clientHeight ?? 380) - 24;
                    const fitScale = Math.max(0.25, Math.min(boxW / bakedPreview.cw, boxH / bakedPreview.ch));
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
              {(['checker', 'dark', 'light'] as const).map((b) => (
                <button key={b} onClick={() => setPreviewBg(b)} className={`px-1.5 py-0.5 rounded-sm capitalize ${b === previewBg ? 'imperial-btn-primary' : 'imperial-btn'}`}>{b === 'checker' ? 'Alpha' : b}</button>
              ))}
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
                  title={L('Tempel JSON aset voxel dari clipboard ke preview', 'Paste voxel asset JSON from clipboard into the preview')}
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
        <div className="lg:col-span-3 lg:order-3 overflow-y-auto p-3 space-y-3 min-h-0 border-t lg:border-t-0 lg:border-l border-[#594126] bg-[#1A120A]">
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
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-[10px] border-t border-[#47331F] pt-2">
              <span className="text-[#B6A489]">{L('Status Atlas Server:', 'Server Atlas Status:')}</span>
              {isServerAtlasReady ? (
                <span className="px-2 py-0.5 rounded-sm bg-[#1D3520] border border-[#54C77B]/60 text-[#CFFFD8] font-bold">
                  ✓ {L('Sudah Dibake & Siap', 'Baked & Up-to-date')}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-sm bg-[#3A2714] border border-[#E6BA64]/60 text-[#F5DFAD]">
                  ⚠ {selectedThemeSummary?.hasBakedAtlas
                    ? L(`Perlu Re-bake (${selectedThemeSummary.atlasStatusReason ?? 'stale'})`, `Needs Re-bake (${selectedThemeSummary.atlasStatusReason ?? 'stale'})`)
                    : L('Belum Dibake', 'Not Baked Yet')}
                </span>
              )}
            </div>

            <div className="flex gap-2 flex-wrap">
              <button onClick={() => void bakeAndPublishServerAtlas(false)} disabled={exportingAtlas} className="imperial-btn-primary px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-50 font-bold">
                <Layers className="w-3.5 h-3.5" /> {exportingAtlas ? `${L('Baking Atlas 4096²', 'Baking 4096² Atlas')} ${atlasBakeStatus}` : L('Bake ke Server (Inkremental)', 'Bake to Server (Incremental)')}
              </button>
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

            {/* Theme Factions & Voxel Actors Preview */}
            <div className="border border-[#47331F] bg-[#160F09] rounded-sm p-2.5 space-y-2 text-[10px]">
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
              {L('Mode review tema (read-only): klik aset di bawah untuk inspeksi preview. Pembuatan/revisi aset dilakukan agen eksternal via VOXEL_ASSET_CONTRACT.md.', 'Read-only theme review: click any asset below to inspect its baked preview. Asset authoring/edits are done by an external agent via VOXEL_ASSET_CONTRACT.md.')}
            </p>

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
                const partCount = entry ? Object.keys(entry.character.parts ?? {}).length : undefined;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => loadRegistryPreset(d.id)}
                    className={`w-full flex items-center gap-2 imperial-inset px-2.5 py-2 rounded-sm text-[11px] text-left transition-colors ${
                      isActiveSlot
                        ? 'border-[#FFE484] bg-[#362714]'
                        : 'hover:border-[#D4A13E]/60'
                    }`}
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
                );
              })}
            </div>
          </section>
        </div>

        {/* Left (order-1 on desktop): multi-tab Chat / Image-to-Voxel */}
        <div
          className="lg:col-span-4 lg:order-1 flex flex-col min-h-[420px] lg:min-h-0 border-t lg:border-t-0 lg:border-r border-[#594126] bg-[#171008]"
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
        </div>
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
