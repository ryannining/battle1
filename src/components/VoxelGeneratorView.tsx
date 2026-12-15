import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  ImagePlus,
  Pause,
  Play,
  RefreshCw,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  bakeDefaultThemeAtlas,
  bakeSpritesheet,
  bakeSpritesheetNative,
  buildAssetById,
  buildPropSample,
  buildSampleCharacter,
  chatVoxelLLM,
  extractCharacterJSON,
  fetchLlmModels,
  inferKind,
  renderVoxel,
  repairCharacter,
  validateCharacter,
  VOXEL_PROP_SYSTEM_PROMPT,
  VOXEL_SYSTEM_PROMPT,
  type BakeResult,
  type PropSampleVariant,
  type SampleVariant,
} from '../engine/voxel';
import type {
  VoxelAngleId,
  VoxelAssetKind,
  VoxelCharacter,
  VoxelChatMessage,
  VoxelGameSlot,
  VoxelLibraryEntry,
  LlmSettings,
} from '../types/voxel';
import type { LanguageMode } from '../types/game';
import { VOXEL_8_ANGLES } from '../types/voxel';
import { VOXEL_ASSET_REGISTRY, VOXEL_REGISTRY_BY_ID, slotLabel, themeKindToGeneratorKind } from '../data/voxelAssetRegistry';
import { soundFX } from '../lib/audio';

const SETTINGS_KEY = 'tk_voxel_llm_v1';
const LIBRARY_KEY = 'tk_voxel_library_v1';
const MAX_IMAGES = 6;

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

function loadLibrary(): VoxelLibraryEntry[] {
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    if (raw) return JSON.parse(raw) as VoxelLibraryEntry[];
  } catch { /* ignore */ }
  return [];
}

async function downscaleImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const max = 1024;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function download(href: string, name: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
}
function downloadText(text: string, name: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const uid = () => `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

interface Props {
  lang: LanguageMode;
  onBack: () => void;
}

export function VoxelGeneratorView({ lang, onBack }: Props) {
  const L = (id: string, en: string) => (lang === 'en' ? en : id);

  const [settings, setSettings] = useState<LlmSettings>(loadSettings);
  const [showSettings, setShowSettings] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [presetId, setPresetId] = useState('openai');
  const [models, setModels] = useState<string[]>([]);
  const [testing, setTesting] = useState(false);

  const [current, setCurrent] = useState<VoxelCharacter>(() => buildSampleCharacter('spearman'));
  const [version, setVersion] = useState(0);
  const [messages, setMessages] = useState<VoxelChatMessage[]>([
    {
      id: uid(), role: 'system', at: Date.now(),
      text: 'Voxel Agent siap. Deskripsikan karakter (Enter untuk kirim), tempel gambar referensi (Ctrl+V / drag), atau pakai contoh. Setiap respons AI = JSON voxel utuh versi terbaru (revisi = kirim pesan lanjutan).',
    },
  ]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const [previewAnim, setPreviewAnim] = useState('idle');
  const [dir8, setDir8] = useState<number>(0);
  const [playing, setPlaying] = useState(true);
  const [outline, setOutline] = useState(false);
  const [shadow, setShadow] = useState(true);
  const [previewBg, setPreviewBg] = useState<'checker' | 'dark' | 'light'>('checker');
  const [displayTime, setDisplayTime] = useState(0);

  const [bakeAngles, setBakeAngles] = useState<number[]>([0, 1, 2, 3, 4, 5, 6, 7]);
  const [bakeAnims, setBakeAnims] = useState<string[]>(['idle', 'walk', 'attack', 'death']);
  const [framesPerClip, setFramesPerClip] = useState(6);
  const [spriteSize, setSpriteSize] = useState(64);
  const [bakeMode, setBakeMode] = useState<'native' | 'upscale'>('native');
  const [baked, setBaked] = useState<BakeResult | null>(null);
  const [baking, setBaking] = useState(false);

  const [jsonDraft, setJsonDraft] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [library, setLibrary] = useState<VoxelLibraryEntry[]>(loadLibrary);
  const [libName, setLibName] = useState('');
  const [assetKind, setAssetKind] = useState<VoxelAssetKind>('character');
  const [slotChoice, setSlotChoice] = useState('none');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timeRef = useRef(0);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const fileRef = useRef<HTMLInputElement | null>(null);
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

  // Sync JSON editor when specimen replaced externally
  const lastSyncedChar = useRef<VoxelCharacter | null>(null);
  useEffect(() => {
    if (lastSyncedChar.current !== current) {
      lastSyncedChar.current = current;
      setJsonDraft(JSON.stringify(current, null, 1));
      setJsonError('');
      setBaked(null);
    }
  }, [current]);

  // Auto-scroll chat
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  // Preview render loop
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (playingRef.current) timeRef.current += dt;
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const yaw = VOXEL_8_ANGLES.find((a) => a.id === dir8)?.yawDeg ?? 90;
          ctx.imageSmoothingEnabled = true;
          renderVoxel(ctx, current, {
            yawDeg: yaw, anim: activeAnim, timeSec: timeRef.current,
            width: canvas.width, height: canvas.height, outline, shadow,
          });
        }
      }
      setDisplayTime((prev) => (Math.abs(prev - timeRef.current) > 0.04 ? timeRef.current % 1000 : prev));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [current, activeAnim, dir8, outline, shadow]);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const imgs = [...files].filter((f) => f.type.startsWith('image/')).slice(0, MAX_IMAGES);
    if (!imgs.length) return;
    const urls: string[] = [];
    for (const f of imgs) {
      try { urls.push(await downscaleImage(f)); } catch { /* skip unreadable */ }
    }
    if (urls.length) setAttachments((prev) => [...prev, ...urls].slice(0, MAX_IMAGES));
  }, []);

  // Paste image reference anywhere in this view
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) { e.preventDefault(); void addFiles(files); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles]);

  const pushSystem = (text: string) => {
    setMessages((prev) => [...prev, { id: uid(), role: 'system', text, at: Date.now() }]);
  };

  const applyCharacter = useCallback((char: VoxelCharacter, fixes: string[], note?: string) => {
    setCurrent(char);
    setVersion((v) => {
      const next = v + 1;
      setMessages((prev) => [...prev, {
        id: uid(), role: 'assistant', at: Date.now(),
        text: note ?? `${L('Specimen diperbarui', 'Specimen updated')} — ${char.name ?? 'Voxel'}`,
        character: char, version: next, fixes,
      }]);
      return next;
    });
    timeRef.current = 0;
  }, [lang]);

  const loadSample = (variant: SampleVariant) => {
    soundFX.playClick();
    setAssetKind('character');
    const char = buildSampleCharacter(variant);
    applyCharacter(char, [], `${L('Contoh dimuat', 'Sample loaded')}: ${char.name}`);
    setPreviewAnim('idle');
  };

  const loadPropSample = (variant: PropSampleVariant) => {
    soundFX.playClick();
    setAssetKind('prop');
    const char = buildPropSample(variant);
    applyCharacter(char, [], `${L('Contoh properti dimuat', 'Prop sample loaded')}: ${char.name}`);
    setPreviewAnim('idle');
  };

  /** LLM round-trip for a history that already ends with the user message. Shared by Send + Retry. */
  const performSend = async (history: VoxelChatMessage[]) => {
    setBusy(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    // Wire: system (+ current specimen for revision context) + history summaries.
    // Full older JSONs are NOT resent every round — only the latest specimen lives in system.
    const basePrompt = assetKind === 'prop' ? VOXEL_PROP_SYSTEM_PROMPT : VOXEL_SYSTEM_PROMPT;
    const systemText = version > 0 || lastSyncedChar.current
      ? `${basePrompt}\n\nCURRENT SPECIMEN (revise this and return the COMPLETE new JSON, full object, no diff):\n${JSON.stringify(current)}`
      : basePrompt;
    let lastUserId = '';
    let lastUser: VoxelChatMessage | undefined;
    history.forEach((m) => { if (m.role === 'user') { lastUserId = m.id; lastUser = m; } });
    const wire = history
      .filter((m) => m.role !== 'system')
      .map((m) => {
        if (m.role === 'assistant') {
          return { role: 'assistant' as const, content: `[Specimen v${m.version ?? '?'} "${m.character?.name ?? 'voxel'}" generated. Latest specimen is in the system prompt.]` };
        }
        const parts: unknown[] = [{ type: 'text', text: m.text }];
        const sendImages = m.id === lastUserId ? (m.images ?? []) : [];
        for (const url of sendImages) parts.push({ type: 'image_url', image_url: { url } });
        return { role: 'user' as const, content: parts };
      });
    const wireMessages = [{ role: 'system' as const, content: systemText }, ...wire];

    try {
      const raw = await chatVoxelLLM(settings, wireMessages as never, ctrl.signal);
      const parsed = extractCharacterJSON(raw);
      const { character, fixes } = repairCharacter(parsed, assetKind);
      if (!character) throw new Error(`${L('JSON tidak dapat diperbaiki', 'Unrepairable JSON')}: ${raw.slice(0, 300)}`);
      const v = validateCharacter(character, assetKind);
      if (v.errors.length) {
        fixes.push(...v.errors.map((e) => `⚠ ${e}`));
      }
      applyCharacter(character, fixes);
      soundFX.playHorn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const aborted = ctrl.signal.aborted;
      setMessages((prev) => [...prev, {
        id: uid(), role: 'system', at: Date.now(), isError: true,
        text: aborted ? `${L('Dibatalkan', 'Cancelled')}.` : `${L('Gagal', 'Failed')}: ${msg}`,
        retryText: lastUser?.text, retryImages: lastUser?.images,
      }]);
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const sendMessage = async (overrideText?: string, withImages = true) => {
    const text = (overrideText ?? input).trim();
    const images = withImages ? [...attachments] : [];
    if ((!text && !images.length) || busy) return;
    if (!settings.baseUrl.trim() || !settings.model.trim()) {
      pushSystem(L('Base URL / Model LLM belum diisi. Buka Pengaturan LLM.', 'LLM Base URL / Model not set. Open LLM Settings.'));
      setShowSettings(true);
      return;
    }
    const userMsg: VoxelChatMessage = {
      id: uid(), role: 'user', at: Date.now(),
      text: text || L('(gambar referensi)', '(reference image)'),
      images: images.length ? images : undefined,
    };
    const history = [...messages, userMsg];
    setMessages(history);
    setInput('');
    setAttachments([]);
    await performSend(history);
  };

  /** Retry a failed round: drop the error bubble, resend the same history (no duplicate user msg). */
  const retryMessage = (msg: VoxelChatMessage) => {
    if (busy) return;
    const history = messages.filter((m) => m.id !== msg.id);
    setMessages(history);
    void performSend(history);
  };

  /** Rollback to an assistant specimen: restore it + version, truncate chat after it. */
  const rollbackToAssistant = (msg: VoxelChatMessage) => {
    if (!msg.character || busy) return;
    const idx = messages.findIndex((m) => m.id === msg.id);
    if (idx < 0) return;
    setCurrent(msg.character);
    setVersion(msg.version ?? 0);
    timeRef.current = 0;
    setMessages([
      ...messages.slice(0, idx + 1),
      {
        id: uid(), role: 'system', at: Date.now(),
        text: `${L('Rollback ke specimen', 'Rolled back to specimen')} v${msg.version ?? '?'} "${msg.character.name ?? 'Voxel'}" — ${L('pesan setelahnya dibuang dari konteks. Ini specimen aktif sekarang.', 'later messages dropped from context. This is now the active specimen.')}`,
      },
    ]);
  };

  /** Rollback chat to just before a user message; restore the specimen active at that point. */
  const rollbackBeforeUser = (msg: VoxelChatMessage) => {
    if (busy) return;
    const idx = messages.findIndex((m) => m.id === msg.id);
    if (idx < 0) return;
    const before = messages.slice(0, idx);
    const prev = [...before].reverse().find((m) => m.role === 'assistant' && m.character);
    const target = prev?.character ?? buildSampleCharacter('spearman');
    setCurrent(target);
    setVersion(prev?.version ?? 0);
    timeRef.current = 0;
    setMessages([
      ...before,
      {
        id: uid(), role: 'system', at: Date.now(),
        text: `${L('Rollback chat', 'Chat rolled back')} — ${L('pesan ini & setelahnya dibuang. Specimen aktif', 'this and later messages dropped. Active specimen')}: ${target.name ?? 'Voxel'}${prev?.version != null ? ` v${prev.version}` : ''}.`,
      },
    ]);
  };

  const repairViaAI = () => {
    const errs = validation.errors.length ? validation.errors.join('\n- ') : '(tidak ada error, tetap poles)';
    void sendMessage(
      `${L('Perbaiki specimen saat ini agar VALID penuh terhadap spek (layers length, palette, tinggi <=20, 4 animasi). Kembalikan JSON utuh.', 'Fix the current specimen to be fully VALID against the spec (layer lengths, palette, height <=20, 4 animations). Return complete JSON.')}\nError saat ini:\n- ${errs}`,
      false,
    );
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

  const applyJsonDraft = () => {
    try {
      const parsed = JSON.parse(jsonDraft);
      const inferred = inferKind(parsed as VoxelCharacter);
      const { character, fixes } = repairCharacter(parsed, inferred === 'prop' || assetKind === 'prop' ? 'prop' : 'character');
      if (!character) { setJsonError('JSON tidak dapat diperbaiki'); return; }
      setJsonError('');
      applyCharacter(character, fixes, `${L('Specimen dari editor JSON', 'Specimen from JSON editor')}: ${character.name ?? 'Voxel'}`);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : String(err));
    }
  };

  const doBake = async () => {
    if (!bakeAngles.length || !bakeAnims.length) return;
    setBaking(true);
    // yield so "Baking…" paints before the heavy synchronous render
    await new Promise((r) => setTimeout(r, 30));
    try {
      const anims = bakeAnims.filter((a) => current.animations?.[a]);
      const result = bakeMode === 'native'
        ? bakeSpritesheetNative(current, { angles: bakeAngles, anims, framesPerClip, pxPerVoxel: 1 })
        : bakeSpritesheet(current, {
            angles: bakeAngles,
            anims,
            framesPerClip,
            spriteSize,
            supersample: spriteSize >= 96 ? 2 : 4,
          });
      setBaked(result);
      soundFX.playHorn();
    } finally {
      setBaking(false);
    }
  };

  const saveToLibrary = () => {
    const name = libName.trim() || current.name || 'Voxel';
    const def = VOXEL_REGISTRY_BY_ID[slotChoice];
    const entry: VoxelLibraryEntry = {
      id: uid(), name, at: Date.now(), character: current,
      assetKind: inferKind(current),
      registryId: def?.id,
      gameSlot: def?.gameSlot,
      manifest: baked?.manifest,
    };
    if (baked) {
      try { entry.sheetDataUrl = baked.canvas.toDataURL('image/png'); } catch { /* skip sheet */ }
    }
    setLibrary((prev) => {
      const rest = def ? prev.filter((e) => e.registryId !== def.id) : prev;
      const next = [entry, ...rest].slice(0, 200);
      try { localStorage.setItem(LIBRARY_KEY, JSON.stringify(next)); }
      catch { try { localStorage.setItem(LIBRARY_KEY, JSON.stringify(next.map(({ sheetDataUrl: _s, ...rest2 }) => rest2))); } catch { /* quota */ } }
      return next;
    });
    pushSystem(def
      ? `${L('Tersimpan ke Library', 'Saved to Library')}: ${name} → ${def.id}${baked ? '' : ` (${L('bake dulu agar sprite ikut terpasang ke game', 'bake first so the sprite plugs into the game')})`}`
      : `${L('Tersimpan ke Library', 'Saved to Library')}: ${name}`);
  };

  const loadLibraryEntry = (e: VoxelLibraryEntry) => {
    if (e.assetKind) setAssetKind(e.assetKind);
    if (e.registryId) setSlotChoice(e.registryId);
    applyCharacter(e.character, [], `${L('Library dimuat', 'Loaded from Library')}: ${e.name}`);
  };

  /** Build the whole built-in "Default" theme: one library entry per static registry ID (JSON only;
   *  the game atlas bakes them on load — no sheet pixels stored, so it fits localStorage). */
  const buildDefaultTheme = () => {
    const now = Date.now();
    const entries: VoxelLibraryEntry[] = [];
    for (const def of VOXEL_ASSET_REGISTRY) {
      const character = buildAssetById(def.id);
      if (!character) continue;
      entries.push({
        id: uid(), name: `${def.label.en} (Default)`, at: now, character,
        assetKind: themeKindToGeneratorKind(def.kind),
        themeId: 'default', registryId: def.id, gameSlot: def.gameSlot,
      });
    }
    setLibrary((prev) => {
      const newIds = new Set(entries.map((e) => e.registryId));
      const rest = prev.filter((e) => e.themeId !== 'default' && !(e.registryId && newIds.has(e.registryId)));
      const next = [...entries, ...rest].slice(0, 200);
      try { localStorage.setItem(LIBRARY_KEY, JSON.stringify(next)); }
      catch { pushSystem(L('Tema dibangun tapi gagal disimpan (kuota localStorage).', 'Theme built but could not be saved (localStorage quota).')); return prev; }
      return next;
    });
    pushSystem(`${L('Tema "Default" dibangun', 'Built "Default" theme')}: ${entries.length} aset (karakter, pohon, rumput, batu, bangunan, tembok) — ${L('atlas game akan me-bake otomatis saat battle dimuat.', 'the game atlas will bake them automatically on battle load.')}`);
    soundFX.playHorn();
  };

  /** Bake the whole Default theme into one shipped atlas PNG+JSON (game loads the image, no runtime bake). */
  const [exportingAtlas, setExportingAtlas] = useState(false);
  const exportThemeAtlas = async () => {
    if (exportingAtlas) return;
    setExportingAtlas(true);
    try {
      const { canvas, manifest } = await bakeDefaultThemeAtlas(0.25);
      download(canvas.toDataURL('image/png'), 'voxel-default-atlas.png');
      downloadText(JSON.stringify(manifest, null, 2), 'voxel-default-atlas.json');
      pushSystem(L('Atlas tema diexport (PNG+JSON). Taruh di folder public/ project — game akan load gambar ini langsung tanpa baking.', 'Theme atlas exported (PNG+JSON). Put them in the project public/ folder — the game loads this image directly with no baking.'));
      soundFX.playHorn();
    } catch (err) {
      pushSystem(`${L('Export atlas gagal', 'Atlas export failed')}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setExportingAtlas(false);
    }
  };

  const duration = activeClip?.duration ?? 1;
  const scrubMax = duration;
  const checkerStyle: React.CSSProperties = previewBg === 'checker'
    ? { backgroundImage: 'conic-gradient(#3a2c1e 25%, #241a11 0 50%, #3a2c1e 0 75%, #241a11 0)', backgroundSize: '24px 24px' }
    : { background: previewBg === 'dark' ? '#14100b' : '#e8dcc3' };

  return (
    <div className="w-full h-full flex flex-col bg-[#1A130D] text-[#EDE0C8]">
      {/* Header */}
      <header className="flex items-center justify-between gap-3 border-b border-[#594126] px-4 py-2.5 shrink-0 flex-wrap">
        <div className="flex items-center gap-3">
          <button onClick={() => { soundFX.playClick(); onBack(); }} className="imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{L('Kembali', 'Back')}</span>
          </button>
          <span className="w-9 h-9 flex items-center justify-center rounded-sm bg-[#78261E] border border-[#E6BA64] text-[#F5DFAD]">
            <Box className="w-5 h-5" />
          </span>
          <div>
            <h1 className="font-display text-base font-bold text-[#F5DFAD] leading-tight">
              {L('Voxel Asset Generator', 'Voxel Asset Generator')}
            </h1>
            <p className="text-[11px] text-[#B6A489] leading-tight">
              {L('Chat Agent Voxel (AI) → specimen JSON → bake sprite isometrik 2D antialiased', 'Voxel Chat Agent (AI) → JSON specimen → baked 2D antialiased isometric sprite')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono-num px-2 py-1 rounded-sm border border-[#594126] bg-[#1D150F] text-[#E6BA64]">
            v{version} · {current.name ?? 'Voxel'}
          </span>
          <button onClick={() => setShowSettings((s) => !s)} className={`px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5 ${showSettings ? 'imperial-btn-primary' : 'imperial-btn'}`}>
            <Settings2 className="w-3.5 h-3.5" />
            <span>{L('LLM API', 'LLM API')}</span>
          </button>
        </div>
      </header>

      {/* LLM settings */}
      {showSettings && (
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

      {/* Body */}
      <div className="flex-1 min-h-0 grid lg:grid-cols-12">
        {/* Left: preview + bake + json + library */}
        <div className="lg:col-span-7 overflow-y-auto p-4 space-y-4 min-h-0">
          {/* Preview */}
          <section className="imperial-panel p-4 rounded-sm space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="font-display text-sm font-bold text-[#F5DFAD] flex items-center gap-1.5">
                <Box className="w-4 h-4 text-[#D4A13E]" />
                {L('Preview Isometrik (animasi hidup)', 'Isometric Preview (animated)')}
              </h2>
              <div className="flex gap-1 flex-wrap">
                {animNames.map((a) => (
                  <button key={a} onClick={() => { setPreviewAnim(a); timeRef.current = 0; }} className={`px-2 py-1 text-[11px] rounded-sm ${a === activeAnim ? 'imperial-btn-primary' : 'imperial-btn'}`}>{a}</button>
                ))}
              </div>
            </div>

            <div className="imperial-inset rounded-sm p-2" style={checkerStyle}>
              <canvas ref={canvasRef} width={720} height={720} className="w-full max-w-[520px] mx-auto block aspect-square" />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button onClick={() => setPlaying((p) => !p)} className="imperial-btn-primary px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1">
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pause' : 'Play'}
              </button>
              <input
                type="range" min={0} max={scrubMax} step={0.01} value={Math.min(scrubMax, displayTime)}
                onChange={(e) => { const v = Number(e.target.value); timeRef.current = v; setDisplayTime(v); }}
                className="flex-1 min-w-[120px] accent-[#D4A13E]"
              />
              <span className="text-[11px] font-mono-num text-[#B6A489]">{displayTime.toFixed(2)}s / {duration.toFixed(2)}s</span>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-[11px]">
              <span className="text-[#D6C5AA] font-bold">{L('Arah (8)', 'Direction (8)')}:</span>
              {VOXEL_8_ANGLES.map((a) => (
                <button key={a.id} onClick={() => setDir8(a.id)} className={`px-2 py-1 rounded-sm ${a.id === dir8 ? 'imperial-btn-primary' : 'imperial-btn'}`}>{a.label} {a.sub}</button>
              ))}
              <span className="text-[#D6C5AA] font-bold ml-2">BG:</span>
              {(['checker', 'dark', 'light'] as const).map((b) => (
                <button key={b} onClick={() => setPreviewBg(b)} className={`px-2 py-1 rounded-sm capitalize ${b === previewBg ? 'imperial-btn-primary' : 'imperial-btn'}`}>{b === 'checker' ? 'Alpha' : b}</button>
              ))}
              <label className="flex items-center gap-1 ml-2 text-[#D6C5AA]"><input type="checkbox" checked={shadow} onChange={(e) => setShadow(e.target.checked)} className="accent-[#D4A13E]" /> Shadow</label>
              <label className="flex items-center gap-1 text-[#D6C5AA]"><input type="checkbox" checked={outline} onChange={(e) => setOutline(e.target.checked)} className="accent-[#D4A13E]" /> Outline</label>
            </div>

            <div className="border-t border-[#47331F] pt-2.5 text-[11px] leading-relaxed">
              <div className="flex items-center gap-2 flex-wrap">
                {validation.errors.length === 0 ? (
                  <span className="flex items-center gap-1 font-bold text-[#7EE092]"><ShieldCheck className="w-3.5 h-3.5" /> {L('Valid terhadap spek', 'Spec-valid')}</span>
                ) : (
                  <span className="flex items-center gap-1 font-bold text-[#F08A7A]"><AlertTriangle className="w-3.5 h-3.5" /> {validation.errors.length} error</span>
                )}
                <span className="text-[#B6A489]">Tinggi {validation.height}{currentKind === 'prop' ? '' : '/20'} voxel · {Object.keys(current.parts ?? {}).length} parts · {voxelCount} voxels · {Object.keys(current.palette ?? {}).length} warna</span>
                {validation.errors.length > 0 && (
                  <button onClick={repairViaAI} disabled={busy} className="imperial-btn-primary px-2 py-1 text-[11px] rounded-sm flex items-center gap-1 disabled:opacity-50">
                    <Sparkles className="w-3 h-3" /> {L('Perbaiki via AI', 'Fix via AI')}
                  </button>
                )}
              </div>
              {validation.errors.length > 0 && (
                <ul className="mt-1 text-[#F0A698] list-disc list-inside">
                  {validation.errors.slice(0, 6).map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              )}
              {validation.warnings.length > 0 && (
                <ul className="mt-1 text-[#D8B56A] list-disc list-inside">
                  {validation.warnings.slice(0, 4).map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              )}
            </div>
          </section>

          {/* Bake */}
          <section className="imperial-panel p-4 rounded-sm space-y-3">
            <h2 className="font-display text-sm font-bold text-[#F5DFAD] flex items-center gap-1.5">
              <Download className="w-4 h-4 text-[#D4A13E]" />
              {L('Bake Sprite 2D Antialiased', 'Bake 2D Antialiased Sprite')}
            </h2>
            <p className="text-[11px] text-[#B6A489] leading-snug">
              {L('Native 1 voxel = 1px: karakter 20 voxel ≈ 20px tinggi (+ footprint iso). Mode Upscale: supersample 4× lalu downscale halus. Anchor = titik tanah per frame dari manifest. Klik sel untuk unduh frame PNG.', 'Native 1 voxel = 1px: a 20-voxel character ≈ 20px tall (+ iso footprint). Upscale mode: 4× supersample then smooth downscale. Anchor = ground point per frame from the manifest. Click a cell to download its PNG frame.')}
            </p>
            <div className="flex items-end gap-3 flex-wrap text-[11px]">
              <div className="space-y-1">
                <span className="font-bold text-[#D6C5AA] block">{L('Resolusi', 'Resolution')}</span>
                <div className="flex gap-1">
                  <button onClick={() => setBakeMode('native')} className={`px-2 py-1.5 rounded-sm ${bakeMode === 'native' ? 'imperial-btn-primary' : 'imperial-btn'}`}>1 voxel = 1px</button>
                  <button onClick={() => setBakeMode('upscale')} className={`px-2 py-1.5 rounded-sm ${bakeMode === 'upscale' ? 'imperial-btn-primary' : 'imperial-btn'}`}>Upscale AA</button>
                </div>
              </div>
              <label className={`space-y-1 block ${bakeMode === 'native' ? 'opacity-40 pointer-events-none' : ''}`}>
                <span className="font-bold text-[#D6C5AA] block">{L('Ukuran sprite', 'Sprite size')}</span>
                <select value={spriteSize} onChange={(e) => setSpriteSize(Number(e.target.value))} className="imperial-inset px-2 py-1.5 text-xs rounded-sm">
                  {[32, 48, 64, 96, 128].map((s) => <option key={s} value={s}>{s}×{s}px</option>)}
                </select>
              </label>
              <label className="space-y-1 block">
                <span className="font-bold text-[#D6C5AA] block">{L('Frame / animasi', 'Frames / anim')}</span>
                <input type="number" min={1} max={16} value={framesPerClip} onChange={(e) => setFramesPerClip(Math.max(1, Math.min(16, Number(e.target.value) || 1)))} className="w-20 imperial-inset px-2 py-1.5 text-xs font-mono-num rounded-sm" />
              </label>
              <div className="space-y-1">
                <span className="font-bold text-[#D6C5AA] block">{L('Arah (8)', 'Directions (8)')}</span>
                <div className="flex gap-1 flex-wrap">
                  {VOXEL_8_ANGLES.map((a) => {
                    const on = bakeAngles.includes(a.id);
                    return <button key={a.id} onClick={() => setBakeAngles((p) => (on ? p.filter((x) => x !== a.id) : [...p, a.id]))} className={`px-2 py-1 rounded-sm ${on ? 'imperial-btn-primary' : 'imperial-btn'}`}>{a.label}</button>;
                  })}
                </div>
              </div>
              <div className="space-y-1">
                <span className="font-bold text-[#D6C5AA] block">{L('Animasi', 'Animations')}</span>
                <div className="flex gap-1 flex-wrap">
                  {animNames.map((a) => {
                    const on = bakeAnims.includes(a);
                    return <button key={a} onClick={() => setBakeAnims((p) => (on ? p.filter((x) => x !== a) : [...p, a]))} className={`px-2 py-1 rounded-sm ${on ? 'imperial-btn-primary' : 'imperial-btn'}`}>{a}</button>;
                  })}
                </div>
              </div>
              <button onClick={() => void doBake()} disabled={baking || !bakeAngles.length || !bakeAnims.length} className="imperial-btn-primary px-4 py-2 text-xs rounded-sm font-display font-bold disabled:opacity-50">
                {baking ? L('Membake…', 'Baking…') : L('Bake Sprite', 'Bake Sprite')}
              </button>
            </div>

            {baked && (
              <div className="space-y-2">
                <div className="imperial-inset p-2 rounded-sm overflow-auto" style={checkerStyle}>
                  <img src={baked.canvas.toDataURL('image/png')} alt="Baked spritesheet" className="block mx-auto max-w-full" style={{ width: Math.min(900, baked.canvas.width * (baked.manifest.pxPerVoxel === 1 ? 4 : 1)), imageRendering: baked.manifest.pxPerVoxel === 1 ? 'pixelated' : 'auto' }} />
                </div>
                <div className="text-[11px] text-[#B6A489]">
                  {L('Layout', 'Layout')}: {baked.manifest.cols}×{baked.manifest.rows} @ {baked.manifest.cellWidth ?? baked.manifest.spriteSize}×{baked.manifest.cellHeight ?? baked.manifest.spriteSize}px{baked.manifest.pxPerVoxel ? ` (1 voxel = ${baked.manifest.pxPerVoxel}px)` : ''} · {baked.manifest.frames.length} frames
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button onClick={() => download(baked.canvas.toDataURL('image/png'), `${(current.name ?? 'voxel').replace(/[^\w-]+/g, '_')}_spritesheet.png`)} className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5" /> Spritesheet PNG
                  </button>
                  <button onClick={() => downloadText(JSON.stringify(baked.manifest, null, 2), `${(current.name ?? 'voxel').replace(/[^\w-]+/g, '_')}_manifest.json`)} className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5" /> Manifest JSON
                  </button>
                  <button onClick={() => downloadText(JSON.stringify(current, null, 1), `${(current.name ?? 'voxel').replace(/[^\w-]+/g, '_')}.voxel.json`)} className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5" /> Voxel JSON
                  </button>
                </div>
                <div className="grid grid-cols-8 gap-1">
                  {baked.manifest.frames.map((f) => (
                    <BakeCell key={f.key} sheet={baked.canvas} frame={f} onDownload={() => {
                      const c = document.createElement('canvas');
                      c.width = f.w; c.height = f.h;
                      c.getContext('2d')!.drawImage(baked.canvas, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
                      download(c.toDataURL('image/png'), `${f.key}.png`);
                    }} />
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* JSON editor */}
          <section className="imperial-panel p-4 rounded-sm space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="font-display text-xs font-bold text-[#F5DFAD]">Specimen JSON {L('(edit manual / revisi tanpa AI)', '(manual edit / revision without AI)')}</h3>
              <div className="flex gap-1.5">
                <button onClick={applyJsonDraft} className="imperial-btn-primary px-2.5 py-1 text-[11px] rounded-sm">{L('Terapkan', 'Apply')}</button>
                <button onClick={() => { void navigator.clipboard?.writeText(jsonDraft); pushSystem(L('JSON disalin ke clipboard', 'JSON copied to clipboard')); }} className="imperial-btn px-2.5 py-1 text-[11px] rounded-sm">{L('Salin', 'Copy')}</button>
              </div>
            </div>
            <textarea value={jsonDraft} onChange={(e) => setJsonDraft(e.target.value)} spellCheck={false} className="w-full h-56 imperial-inset p-2.5 text-[10px] font-mono-num rounded-sm leading-snug" />
            {jsonError && <p className="text-[11px] text-[#F08A7A] break-words">{jsonError}</p>}
            <p className="text-[10px] text-[#8F7C62]">{L('Repair otomatis: layer dipad/trim ke ukuran persis, part wajib hilang dibuat minimal/mirror, animasi wajib ditambah kosong.', 'Auto-repair: layers padded/trimmed to exact size, missing required parts synthesized/mirrored, missing animations added empty.')}</p>
          </section>

          {/* Library */}
          <section className="imperial-panel p-4 rounded-sm space-y-2">
            <h3 className="font-display text-xs font-bold text-[#F5DFAD] flex items-center gap-1.5">
              <FolderOpen className="w-3.5 h-3.5 text-[#D4A13E]" /> {L('Library Specimen (lokal)', 'Specimen Library (local)')}
            </h3>
            <div className="flex gap-2 flex-wrap">
              <button onClick={buildDefaultTheme} className="imperial-btn-primary px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> {L('Bangun Tema "Default" (semua aset)', 'Build "Default" Theme (all assets)')}
              </button>
              <button onClick={() => void exportThemeAtlas()} disabled={exportingAtlas} className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-50">
                <Download className="w-3.5 h-3.5" /> {exportingAtlas ? L('Membake atlas…', 'Baking atlas…') : L('Export Atlas Tema (.png)', 'Export Theme Atlas (.png)')}
              </button>
              <span className="text-[10px] text-[#8F7C62] py-1.5">{L('31 ID registry → library. Bake per aset bila ingin unduh sheet; atlas game me-bake sisanya otomatis.', '31 registry IDs → library. Bake per asset to download its sheet; the game atlas bakes the rest automatically.')}</span>
            </div>
            <div className="flex gap-2 flex-wrap">
              <input value={libName} onChange={(e) => setLibName(e.target.value)} placeholder={current.name ?? 'Voxel'} className="flex-1 imperial-inset px-2.5 py-1.5 text-xs rounded-sm min-w-[140px]" />
              <select value={slotChoice} onChange={(e) => setSlotChoice(e.target.value)} title={L('ID tema statis: bake lalu simpan = plug-and-play ke atlas game', 'Static theme ID: bake then save = plug-and-play into the game atlas')} className="imperial-inset px-2 py-1.5 text-xs rounded-sm text-[#F5DFAD] max-w-[240px]">
                <option value="none">— {L('Tidak dipasang ke game', 'Not plugged into game')} —</option>
                {VOXEL_ASSET_REGISTRY.map((d) => (
                  <option key={d.id} value={d.id}>{d.id} · {lang === 'en' ? d.label.en : d.label.id}</option>
                ))}
              </select>
              <button onClick={saveToLibrary} className="imperial-btn-primary px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5">
                <Save className="w-3.5 h-3.5" /> {L('Simpan', 'Save')}
              </button>
            </div>
            <p className="text-[10px] text-[#8F7C62]">{L('Pilih ID tema (registry statis) + Bake dulu → specimen plug-and-play ke game: unit/pohon/bangunan/tembok langsung di atlas; rumput/batu sebagai scatter_<id> (tampil di map setelah scatter-pass renderer).', 'Pick a theme ID (static registry) + Bake first → specimen plugs into the game: units/trees/structures/walls go straight into the atlas; grass/rocks as scatter_<id> (appear on the map after the renderer scatter pass).')}</p>
            {library.length === 0 && <p className="text-[11px] text-[#8F7C62]">{L('Belum ada specimen tersimpan.', 'No saved specimens yet.')}</p>}
            <div className="space-y-1.5">
              {library.map((e) => (
                <div key={e.id} className="flex items-center gap-2 imperial-inset px-2.5 py-1.5 rounded-sm text-[11px]">
                  {e.sheetDataUrl && <img src={e.sheetDataUrl} alt="" className="w-8 h-8 object-contain shrink-0" />}
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-[#F5DFAD] truncate">{e.name}</div>
                    <div className="text-[#8F7C62]">{new Date(e.at).toLocaleString()} · {Object.keys(e.character.parts ?? {}).length} parts{e.sheetDataUrl ? ' · ada spritesheet' : ''}{e.registryId ? ` · ${e.registryId}` : e.gameSlot ? ` · ${slotLabel(e.gameSlot)}` : ''}</div>
                  </div>
                  <button onClick={() => loadLibraryEntry(e)} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">{L('Muat', 'Load')}</button>
                  <button onClick={() => { setLibrary((prev) => { const next = prev.filter((x) => x.id !== e.id); try { localStorage.setItem(LIBRARY_KEY, JSON.stringify(next)); } catch { /* ignore */ } return next; }); }} className="imperial-btn px-2 py-1 text-[11px] rounded-sm" title="Delete">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right: chat agent */}
        <div
          className="lg:col-span-5 flex flex-col min-h-[480px] lg:min-h-0 border-t lg:border-t-0 lg:border-l border-[#594126] bg-[#171008]"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); void addFiles(e.dataTransfer.files); }}
        >
          <div className="px-4 py-2.5 border-b border-[#594126] flex items-center justify-between gap-2 shrink-0">
            <h2 className="font-display text-sm font-bold text-[#F5DFAD] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#D4A13E]" />
              {L('Chat Agent Voxel', 'Voxel Chat Agent')}
            </h2>
            <button onClick={() => { setMessages([{ id: uid(), role: 'system', at: Date.now(), text: L('Percakapan dibersihkan. Specimen saat ini tetap aktif untuk revisi.', 'Conversation cleared. Current specimen stays active for revision.') }]); }} className="imperial-btn px-2 py-1 text-[11px] rounded-sm flex items-center gap-1">
              <Trash2 className="w-3 h-3" /> {L('Bersihkan', 'Clear')}
            </button>
          </div>

          <div className="px-4 py-2 flex gap-1.5 flex-wrap items-center border-b border-[#3b2a18] shrink-0">
            <div className="flex gap-1">
              <button onClick={() => setAssetKind('character')} className={`px-2 py-1 text-[11px] rounded-sm ${assetKind === 'character' ? 'imperial-btn-primary' : 'imperial-btn'}`}>{L('Karakter', 'Character')}</button>
              <button onClick={() => setAssetKind('prop')} className={`px-2 py-1 text-[11px] rounded-sm ${assetKind === 'prop' ? 'imperial-btn-primary' : 'imperial-btn'}`}>{L('Properti', 'Prop')}</button>
            </div>
            <span className="text-[11px] text-[#B6A489] py-1">{L('Contoh', 'Sample')}:</span>
            {assetKind === 'character' ? (
              <>
                <button onClick={() => loadSample('spearman')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Shu Spearman</button>
                <button onClick={() => loadSample('archer')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Wei Archer</button>
                <button onClick={() => loadSample('shieldman')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Wu Shieldman</button>
                <button onClick={() => loadSample('halberdier')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Halberdier</button>
                <button onClick={() => loadSample('crossbowman')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Crossbowman</button>
                <button onClick={() => loadSample('fire_archer')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Fire Archer</button>
                <button onClick={() => loadSample('heavy_cavalry')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Kavaleri Berat</button>
                <button onClick={() => loadSample('horse_archer')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Pemanah Berkuda</button>
              </>
            ) : (
              <>
                <button onClick={() => loadPropSample('pine')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Pinus</button>
                <button onClick={() => loadPropSample('sakura')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Sakura</button>
                <button onClick={() => loadPropSample('house')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Rumah</button>
                <button onClick={() => loadPropSample('tower')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Menara</button>
                <button onClick={() => loadPropSample('grass')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Rumput</button>
                <button onClick={() => loadPropSample('rock')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Batu</button>
                <button onClick={() => loadPropSample('rockCluster')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Gugusan Batu</button>
                <button onClick={() => loadPropSample('wall')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Tembok</button>
                <button onClick={() => loadPropSample('wallCorner')} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">Sudut Tembok</button>
              </>
            )}
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0">
            {messages.map((m) => (
              <ChatBubble key={m.id} msg={m} isCurrent={m.character === current} onRollback={() => rollbackToAssistant(m)} onRollbackUser={() => rollbackBeforeUser(m)} onRetry={() => retryMessage(m)} disabled={busy} />
            ))}
            {busy && (
              <div className="flex items-center gap-2 text-[12px] text-[#E6BA64]">
                <span className="animate-pulse">{L('Voxel Agent sedang merakit voxel…', 'Voxel Agent is assembling voxels…')}</span>
                <button onClick={() => abortRef.current?.abort()} className="imperial-btn px-2 py-1 text-[11px] rounded-sm flex items-center gap-1">
                  <X className="w-3 h-3" /> Stop
                </button>
              </div>
            )}
          </div>

          <div className="border-t border-[#594126] p-3 space-y-2 shrink-0">
            {attachments.length > 0 && (
              <div className="flex gap-2 flex-wrap">
                {attachments.map((url, i) => (
                  <div key={i} className="relative group">
                    <img src={url} alt="" className="w-14 h-14 object-cover rounded-sm border border-[#8c6a3f]" />
                    <button onClick={() => setAttachments((p) => p.filter((_, j) => j !== i))} className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#78261E] border border-[#E6BA64] text-white flex items-center justify-center">
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendMessage(); } }}
              rows={3}
              placeholder={L('Deskripsikan karakter… mis. “prajurit tombak Shu, helm besi berbulu, baju merah, wajah tegas”. Revisi: “ganti helm jadi topi jerami, tambah perisai”. Ctrl+V tempel gambar.', 'Describe the character… e.g. “Shu spearman, feathered iron helmet, red robe, stern face”. Revision: “swap helmet for straw hat, add shield”. Ctrl+V paste image.')}
              className="w-full imperial-inset px-3 py-2 text-xs rounded-sm resize-none leading-relaxed"
            />
            <div className="flex items-center gap-2">
              <button onClick={() => fileRef.current?.click()} className="imperial-btn px-2.5 py-2 text-xs rounded-sm flex items-center gap-1.5">
                <ImagePlus className="w-4 h-4" /> {L('Gambar', 'Image')}
              </button>
              <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ''; }} />
              <span className="text-[10px] text-[#8F7C62] flex-1">{L('atau drag & drop / paste (Ctrl+V) ke panel chat', 'or drag & drop / paste (Ctrl+V) onto the chat panel')}</span>
              <button onClick={() => void sendMessage()} disabled={busy || (!input.trim() && !attachments.length)} className="imperial-btn-primary px-4 py-2 text-xs rounded-sm font-display font-bold flex items-center gap-1.5 disabled:opacity-40">
                <Send className="w-3.5 h-3.5" /> {L('Kirim', 'Send')}
              </button>
            </div>
            {(!settings.baseUrl.trim() || !settings.model.trim()) && (
              <p className="text-[10px] text-[#D8B56A]">{L('Isi Base URL + Model di Pengaturan LLM untuk generate via AI. Preview, contoh, edit JSON & bake tetap bisa tanpa AI.', 'Fill Base URL + Model in LLM Settings to generate via AI. Preview, samples, JSON editing & baking work without AI.')}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- subcomponents

function BakeCell({ sheet, frame, onDownload }: { sheet: HTMLCanvasElement; frame: BakeResult['manifest']['frames'][number]; onDownload: () => void }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (ctx) ctx.drawImage(sheet, frame.x, frame.y, frame.w, frame.h, 0, 0, c.width, c.height);
  }, [sheet, frame]);
  return (
    <button onClick={onDownload} title={`${frame.key} — klik unduh PNG`} className="imperial-inset rounded-sm p-0.5 hover:border-[#E6BA64] border border-transparent transition-colors">
      <canvas ref={ref} width={frame.w} height={frame.h} className="w-full h-auto block" style={{ imageRendering: 'auto' }} />
      <div className="text-[8px] font-mono-num text-[#B6A489] truncate px-0.5 pb-0.5">{frame.angle}_{frame.anim}_{frame.frame}</div>
    </button>
  );
}

function ChatBubble({ msg, isCurrent, disabled, onRollback, onRollbackUser, onRetry }: {
  msg: VoxelChatMessage; isCurrent: boolean; disabled?: boolean;
  onRollback: () => void; onRollbackUser: () => void; onRetry: () => void;
}) {
  const [openJson, setOpenJson] = useState(false);
  if (msg.role === 'system') {
    return (
      <div className={`text-[11px] border-l-2 pl-2.5 py-0.5 ${msg.isError ? 'border-[#B84A38] text-[#F0A698]' : 'border-[#594126] text-[#A68F6E] italic'}`}>
        <span>{msg.text}</span>
        {msg.isError && (
          <button onClick={onRetry} disabled={disabled} className="ml-2 imperial-btn-primary px-2 py-0.5 text-[11px] rounded-sm inline-flex items-center gap-1 not-italic disabled:opacity-40">
            <RefreshCw className="w-3 h-3" /> {`Coba Lagi`}
          </button>
        )}
      </div>
    );
  }
  if (msg.role === 'user') {
    return (
      <div className="flex justify-end items-start gap-1.5">
        <button onClick={onRollbackUser} disabled={disabled} title="Rollback chat ke sebelum pesan ini (specimen ikut mundur)" className="imperial-btn px-1.5 py-1 text-[10px] rounded-sm shrink-0 disabled:opacity-40">{`↩`}</button>
        <div className="max-w-[85%] bg-[#3a2a16] border border-[#8c6a3f] rounded-sm px-3 py-2 text-xs leading-relaxed">
          {msg.images && msg.images.length > 0 && (
            <div className="flex gap-1.5 flex-wrap mb-1.5">
              {msg.images.map((url, i) => <img key={i} src={url} alt="" className="w-16 h-16 object-cover rounded-sm border border-[#594126]" />)}
            </div>
          )}
          <p className="whitespace-pre-wrap break-words">{msg.text}</p>
        </div>
      </div>
    );
  }
  const bubbleKind = msg.character ? inferKind(msg.character) : 'character';
  const v = msg.character ? validateCharacter(msg.character, bubbleKind) : null;
  const voxelN = msg.character ? Object.values(msg.character.parts ?? {}).reduce((acc, p) => acc + (p.layers ?? []).join('').split('').filter((c) => c !== '0').length, 0) : 0;
  return (
    <div className="flex justify-start">
      <div className="max-w-[90%] bg-[#241a11] border border-[#594126] rounded-sm px-3 py-2 text-xs leading-relaxed space-y-1.5">
        <p className="font-bold text-[#F5DFAD] flex items-center gap-1.5 flex-wrap">
          <Box className="w-3.5 h-3.5 text-[#D4A13E]" />
          {msg.text}
          {msg.version != null && <span className="text-[10px] font-mono-num text-[#E6BA64]">v{msg.version}</span>}
          {isCurrent && <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-[#3d5a2a] border border-[#7EE092] text-[#CFFFD8]">aktif</span>}
        </p>
        {msg.character && (
          <p className="text-[11px] text-[#B6A489]">
            {Object.keys(msg.character.parts ?? {}).length} parts · {voxelN} voxels · tinggi {v?.height}{bubbleKind === 'prop' ? '' : '/20'} · {Object.keys(msg.character.animations ?? {}).length} animasi
            {v && v.errors.length === 0 && <span className="text-[#7EE092] font-bold"> · valid</span>}
            {v && v.errors.length > 0 && <span className="text-[#F08A7A] font-bold"> · {v.errors.length} error</span>}
          </p>
        )}
        {msg.fixes && msg.fixes.length > 0 && (
          <ul className="text-[10px] text-[#D8B56A] list-disc list-inside max-h-28 overflow-y-auto">
            {msg.fixes.slice(0, 10).map((f, i) => <li key={i}>{f}</li>)}
          </ul>
        )}
        <div className="flex gap-1.5 flex-wrap pt-0.5">
          {!isCurrent && msg.character && (
            <button onClick={onRollback} disabled={disabled} title="Rollback: specimen ini jadi aktif, chat sesudahnya dibuang" className="imperial-btn px-2 py-1 text-[11px] rounded-sm disabled:opacity-40">{`↩ Rollback`}</button>
          )}
          {msg.character && (
            <>
              <button onClick={() => setOpenJson((o) => !o)} className="imperial-btn px-2 py-1 text-[11px] rounded-sm">{openJson ? 'Tutup JSON' : 'Lihat JSON'}</button>
              <button onClick={() => downloadText(JSON.stringify(msg.character, null, 1), `${(msg.character?.name ?? 'voxel').replace(/[^\w-]+/g, '_')}.voxel.json`)} className="imperial-btn px-2 py-1 text-[11px] rounded-sm flex items-center gap-1">
                <Download className="w-3 h-3" /> JSON
              </button>
            </>
          )}
        </div>
        {openJson && msg.character && (
          <pre className="text-[9px] font-mono-num text-[#C7B497] bg-[#14100b] border border-[#3b2a18] rounded-sm p-2 max-h-56 overflow-auto whitespace-pre-wrap break-all">
            {JSON.stringify(msg.character, null, 1)}
          </pre>
        )}
      </div>
    </div>
  );
}
