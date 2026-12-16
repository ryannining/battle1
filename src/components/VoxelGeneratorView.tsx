import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Check,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  ImagePlus,
  Layers,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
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
  measureVoxelBounds,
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
import {
  activateServerVoxelTheme,
  deleteServerVoxelTheme,
  fetchServerVoxelTheme,
  listServerVoxelThemes,
  saveServerVoxelTheme,
  saveServerVoxelThemeAtlas,
  slugifyThemeId,
  type VoxelThemeSummary,
} from '../lib/voxelThemes';

const SETTINGS_KEY = 'tk_voxel_llm_v1';
const LEGACY_LIBRARY_KEY = 'tk_voxel_library_v1';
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
  initialThemeId?: string;
  onThemeChanged?: (activeThemeId: string) => void;
}

export function VoxelGeneratorView({ lang, onBack, initialThemeId, onThemeChanged }: Props) {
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

  const [showJsonEditor, setShowJsonEditor] = useState(false);
  const [showChatGuide, setShowChatGuide] = useState(true);
  const [jsonDraft, setJsonDraft] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [themes, setThemes] = useState<VoxelThemeSummary[]>([{ id: 'default', name: 'Default', updatedAt: 0, entryCount: VOXEL_ASSET_REGISTRY.length, builtin: true }]);
  const [activeThemeId, setActiveThemeId] = useState<string>(initialThemeId ?? 'default');
  const [selectedThemeId, setSelectedThemeId] = useState<string>(initialThemeId ?? 'default');
  const [newThemeName, setNewThemeName] = useState('');
  const [themeBusy, setThemeBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const [legacyLocalCount, setLegacyLocalCount] = useState<number>(() => readLegacyLocalLibrary().length);
  const [library, setLibrary] = useState<VoxelLibraryEntry[]>([]);
  const [libName, setLibName] = useState('');
  const [assetKind, setAssetKind] = useState<VoxelAssetKind>('character');
  const [slotChoice, setSlotChoice] = useState('none');

  // Batch All-Assets Generation & Server Atlas Bake Workflow
  const [batchStylePrompt, setBatchStylePrompt] = useState(
    'Gaya Tiga Kerajaan Dinasti Han klasik: siluet tajam, kontras warna baju zirah & atap tegas, siap zoom 400%',
  );
  const [batchScope, setBatchScope] = useState<'all' | 'missing' | 'military' | 'buildings' | 'nature' | 'custom'>('all');
  const [customBatchIds, setCustomBatchIds] = useState<string[]>(() => VOXEL_ASSET_REGISTRY.map((d) => d.id));
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number; currentId: string }>({
    done: 0,
    total: 0,
    currentId: '',
  });
  const [batchStatuses, setBatchStatuses] = useState<Record<string, 'pending' | 'running' | 'done' | 'error'>>({});
  const batchAbortRef = useRef<AbortController | null>(null);
  const [atlasBakeStatus, setAtlasBakeStatus] = useState('');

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

  // Sync JSON editor only when explicitly opened (avoids freezing on multi-MB buildings)
  const lastSyncedChar = useRef<VoxelCharacter | null>(null);
  useEffect(() => {
    if (lastSyncedChar.current !== current) {
      lastSyncedChar.current = current;
      setJsonError('');
      setBaked(null);
    }
    if (showJsonEditor) {
      setJsonDraft(JSON.stringify(current, null, 1));
    } else if (jsonDraft) {
      setJsonDraft('');
    }
  }, [current, showJsonEditor]);

  // Auto-scroll chat
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  // Pre-bake animation frames once per (current, activeAnim, dir8, outline, shadow)
  // so playback is pure 60fps canvas blit instead of real-time CPU raytracing!
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const canvas0 = canvasRef.current;
    const yaw = VOXEL_8_ANGLES.find((a) => a.id === dir8)?.yawDeg ?? 90;
    const clip = current.animations?.[activeAnim];
    const dur = clip?.duration ?? 0;
    const W = canvas0?.width ?? 480;
    const H = canvas0?.height ?? 480;

    let fixedScale: number | undefined;
    let fixedOrigin: [number, number] | undefined;
    {
      const sampleDur = Math.max(0.01, dur || 1);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const ratio of dur > 0.01 ? [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1] : [0]) {
        const b = measureVoxelBounds(current, yaw, activeAnim, ratio * sampleDur, shadow);
        if (!Number.isFinite(b.minX)) continue;
        if (b.minX < minX) minX = b.minX;
        if (b.maxX > maxX) maxX = b.maxX;
        if (b.minY < minY) minY = b.minY;
        if (b.maxY > maxY) maxY = b.maxY;
      }
      if (Number.isFinite(minX)) {
        const bw = Math.max(0.001, maxX - minX);
        const bh = Math.max(0.001, maxY - minY);
        const pad = Math.max(2, Math.min(W, H) * 0.04);
        const s = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
        fixedScale = s;
        fixedOrigin = [(W - bw * s) * 0.5 - minX * s, H - pad - maxY * s];
      }
    }

    const frameCount = dur > 0.01 ? 10 : 1;
    const bakedFrames: HTMLCanvasElement[] = [];
    for (let i = 0; i < frameCount; i++) {
      const fc = document.createElement('canvas');
      fc.width = W;
      fc.height = H;
      const fctx = fc.getContext('2d');
      if (fctx) {
        fctx.imageSmoothingEnabled = false;
        const t = frameCount === 1 ? 0 : (i / frameCount) * dur;
        renderVoxel(fctx, current, {
          yawDeg: yaw,
          anim: activeAnim,
          timeSec: t,
          width: W,
          height: H,
          outline,
          shadow,
          fixedScale,
          fixedOrigin,
        });
      }
      bakedFrames.push(fc);
    }

    let lastDrawnIdx = -1;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (playingRef.current && dur > 0.01) timeRef.current += dt;
      const idx =
        dur > 0.01
          ? Math.min(
              bakedFrames.length - 1,
              Math.floor((((timeRef.current % dur) + dur) % dur / dur) * bakedFrames.length),
            )
          : 0;
      const canvas = canvasRef.current;
      if (canvas && idx !== lastDrawnIdx) {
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

  const applyCharacter = useCallback((char: VoxelCharacter, fixes: string[], note?: string, silent = false) => {
    setCurrent(char);
    if (!silent) {
      setVersion((v) => {
        const next = v + 1;
        setMessages((prev) => [...prev, {
          id: uid(), role: 'assistant', at: Date.now(),
          text: note ?? `${L('Specimen diperbarui', 'Specimen updated')} — ${char.name ?? 'Voxel'}`,
          character: char, version: next, fixes,
        }]);
        return next;
      });
    }
    timeRef.current = 0;
  }, [lang]);

  const loadSample = (variant: SampleVariant) => {
    soundFX.playClick();
    setAssetKind('character');
    const char = buildSampleCharacter(variant);
    applyCharacter(char, [], undefined, true);
    setPreviewAnim('idle');
  };

  const loadPropSample = (variant: PropSampleVariant) => {
    soundFX.playClick();
    setAssetKind('prop');
    const char = buildPropSample(variant);
    applyCharacter(char, [], `${L('Contoh properti dimuat', 'Prop sample loaded')}: ${char.name}`);
    setPreviewAnim('idle');
  };

  const loadRegistryPreset = (registryId: string) => {
    const def = VOXEL_REGISTRY_BY_ID[registryId];
    const char = buildAssetById(registryId);
    if (!def || !char) return;
    soundFX.playClick();
    setAssetKind(themeKindToGeneratorKind(def.kind));
    setSlotChoice(def.id);
    setLibName(def.label.en);
    applyCharacter(char, [], `${L('Preset game dimuat', 'Game preset loaded')}: ${def.id}`);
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
        ? bakeSpritesheetNative(current, { angles: bakeAngles, anims, framesPerClip, pxPerVoxel: 1, groundShadow: shadow })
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

  const loadThemeEntries = useCallback(async (themeId: string) => {
    setThemeBusy(true);
    setServerError('');
    try {
      const data = await fetchServerVoxelTheme(themeId);
      setLibrary(data.entries ?? []);
      setSelectedThemeId(themeId);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setThemeBusy(false);
    }
  }, []);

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
      setLibrary(data.entries ?? []);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
      setLibrary(readLegacyLocalLibrary());
    } finally {
      setThemeBusy(false);
    }
  }, [onThemeChanged]);

  useEffect(() => {
    void refreshServerThemes(initialThemeId);
  }, [initialThemeId, refreshServerThemes]);

  const persistThemeEntries = async (
    nextEntries: VoxelLibraryEntry[],
    targetThemeId = selectedThemeId,
    activate = false,
  ): Promise<boolean> => {
    setThemeBusy(true);
    setServerError('');
    const displayName = themes.find((t) => t.id === targetThemeId)?.name ?? targetThemeId;
    try {
      await saveServerVoxelTheme(targetThemeId, {
        name: displayName,
        entries: nextEntries.slice(0, 300),
        activate,
      });
      setLibrary(nextEntries);
      const list = await listServerVoxelThemes();
      setThemes(list.themes);
      setActiveThemeId(list.activeThemeId);
      onThemeChanged?.(list.activeThemeId);
      return true;
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setThemeBusy(false);
    }
  };

  const createServerTheme = async () => {
    const rawName = newThemeName.trim();
    const id = slugifyThemeId(rawName);
    if (!id) {
      pushSystem(L('Nama tema harus mengandung huruf/angka (mis. "xxx").', 'Theme name must contain letters/numbers (e.g. "xxx").'));
      return;
    }
    setThemeBusy(true);
    setServerError('');
    try {
      await saveServerVoxelTheme(id, { name: rawName, entries: [], activate: true });
      setNewThemeName('');
      await refreshServerThemes(id);
      pushSystem(`${L('Tema server dibuat & diaktifkan', 'Server theme created & activated')}: "${rawName}" (${id})`);
      soundFX.playHorn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setServerError(msg);
      pushSystem(`${L('Gagal membuat tema', 'Failed to create theme')}: ${msg}`);
    } finally {
      setThemeBusy(false);
    }
  };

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

  const deleteSelectedTheme = async () => {
    if (selectedThemeId === 'default') return;
    setThemeBusy(true);
    setServerError('');
    try {
      const removedName = themes.find((t) => t.id === selectedThemeId)?.name ?? selectedThemeId;
      await deleteServerVoxelTheme(selectedThemeId);
      await refreshServerThemes('default');
      pushSystem(`${L('Tema dihapus dari server', 'Theme deleted from server')}: ${removedName}`);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
    } finally {
      setThemeBusy(false);
    }
  };

  const saveToLibrary = async () => {
    const name = libName.trim() || current.name || 'Voxel';
    const def = VOXEL_REGISTRY_BY_ID[slotChoice];
    const entry: VoxelLibraryEntry = {
      id: uid(), name, at: Date.now(), character: current,
      assetKind: inferKind(current),
      themeId: selectedThemeId,
      registryId: def?.id,
      gameSlot: def?.gameSlot,
      manifest: baked?.manifest,
    };
    if (baked) {
      try { entry.sheetDataUrl = baked.canvas.toDataURL('image/png'); } catch { /* skip sheet */ }
    }
    const rest = def ? library.filter((e) => e.registryId !== def.id) : library;
    const next = [entry, ...rest].slice(0, 200);
    const ok = await persistThemeEntries(next, selectedThemeId);
    if (ok) {
      pushSystem(def
        ? `${L('Tersimpan ke tema server', 'Saved to server theme')} [${selectedThemeId}]: ${name} → ${def.id}`
        : `${L('Tersimpan ke tema server', 'Saved to server theme')} [${selectedThemeId}]: ${name}`);
    }
  };

  const deleteLibraryEntry = async (entryId: string) => {
    const next = library.filter((x) => x.id !== entryId);
    await persistThemeEntries(next, selectedThemeId);
  };

  const importLegacyLocalLibrary = async () => {
    const legacy = readLegacyLocalLibrary();
    if (!legacy.length) return;
    const seenReg = new Set(library.map((e) => e.registryId).filter(Boolean));
    const seenId = new Set(library.map((e) => e.id));
    const additions = legacy
      .filter((e) => !seenId.has(e.id) && !(e.registryId && seenReg.has(e.registryId)))
      .map((e) => ({ ...e, themeId: selectedThemeId }));
    const next = [...additions, ...library].slice(0, 200);
    const ok = await persistThemeEntries(next, selectedThemeId);
    if (ok) {
      pushSystem(`${L('Diimpor dari localStorage ke tema server', 'Imported from localStorage to server theme')} [${selectedThemeId}]: ${additions.length} aset.`);
      setLegacyLocalCount(legacy.length);
      soundFX.playHorn();
    }
  };

  const loadLibraryEntry = (e: VoxelLibraryEntry) => {
    soundFX.playClick();
    if (e.assetKind) setAssetKind(e.assetKind);
    if (e.registryId) setSlotChoice(e.registryId);
    applyCharacter(e.character, [], undefined, true);
  };

  /** Populate all 36 built-in registry presets into the currently selected server theme so users can customize & save them. */
  const buildDefaultTheme = async () => {
    const now = Date.now();
    const entries: VoxelLibraryEntry[] = [];
    for (const def of VOXEL_ASSET_REGISTRY) {
      const character = buildAssetById(def.id);
      if (!character) continue;
      entries.push({
        id: uid(), name: `${def.label.en} (${selectedThemeId})`, at: now, character,
        assetKind: themeKindToGeneratorKind(def.kind),
        themeId: selectedThemeId, registryId: def.id, gameSlot: def.gameSlot,
      });
    }
    const newIds = new Set(entries.map((e) => e.registryId));
    const rest = library.filter((e) => !(e.registryId && newIds.has(e.registryId)));
    const next = [...entries, ...rest].slice(0, 200);
    const ok = await persistThemeEntries(next, selectedThemeId);
    if (ok) {
      pushSystem(`${L(`Seluruh ${entries.length} preset dibangun & disimpan ke tema server`, `Built & saved ${entries.length} presets into server theme`)} "${selectedThemeId}".`);
      soundFX.playHorn();
    }
  };

  const savedRegistryIds = useMemo(
    () => new Set(library.map((e) => e.registryId).filter(Boolean) as string[]),
    [library],
  );

  const batchTargetIds = useMemo(() => {
    if (batchScope === 'all') return VOXEL_ASSET_REGISTRY.map((d) => d.id);
    if (batchScope === 'missing') return VOXEL_ASSET_REGISTRY.filter((d) => !savedRegistryIds.has(d.id)).map((d) => d.id);
    if (batchScope === 'military') return VOXEL_ASSET_REGISTRY.filter((d) => d.kind === 'character' || d.kind === 'siege').map((d) => d.id);
    if (batchScope === 'buildings') return VOXEL_ASSET_REGISTRY.filter((d) => d.kind === 'structure' || d.kind === 'wall').map((d) => d.id);
    if (batchScope === 'nature') return VOXEL_ASSET_REGISTRY.filter((d) => d.kind === 'tree' || d.kind === 'grass' || d.kind === 'rock').map((d) => d.id);
    return customBatchIds;
  }, [batchScope, savedRegistryIds, customBatchIds]);

  const toggleCustomBatchId = (id: string) => {
    setBatchScope('custom');
    setCustomBatchIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  /** Sequential batch generation for all target game slots with incremental server saving. */
  const runBatchGenerateAI = async () => {
    if (batchRunning || busy) return;
    if (!settings.baseUrl.trim() || !settings.model.trim()) {
      pushSystem(L('Base URL / Model LLM belum diisi. Buka Pengaturan LLM.', 'LLM Base URL / Model not set. Open LLM Settings.'));
      setShowSettings(true);
      return;
    }
    const targets = VOXEL_ASSET_REGISTRY.filter((d) => batchTargetIds.includes(d.id));
    if (targets.length === 0) {
      pushSystem(L('Tidak ada slot aset terpilih untuk batch.', 'No asset slots selected for batch.'));
      return;
    }

    setBatchRunning(true);
    const ctrl = new AbortController();
    batchAbortRef.current = ctrl;
    const initStatuses: Record<string, 'pending' | 'running' | 'done' | 'error'> = {};
    for (const t of targets) initStatuses[t.id] = 'pending';
    setBatchStatuses(initStatuses);
    setBatchProgress({ done: 0, total: targets.length, currentId: targets[0].id });

    let workingEntries = [...library];
    const displayName = themes.find((t) => t.id === selectedThemeId)?.name ?? selectedThemeId;
    let okCount = 0;

    try {
      for (let i = 0; i < targets.length; i++) {
        if (ctrl.signal.aborted) break;
        const def = targets[i];
        setBatchProgress({ done: i, total: targets.length, currentId: def.id });
        setBatchStatuses((prev) => ({ ...prev, [def.id]: 'running' }));

        const genKind = themeKindToGeneratorKind(def.kind);
        const sysPrompt = genKind === 'character' ? VOXEL_SYSTEM_PROMPT : VOXEL_PROP_SYSTEM_PROMPT;
        const animHint = def.requiredAnims.length ? def.requiredAnims.join(', ') : 'idle';
        const orientHint =
          def.kind === 'wall' || def.gameSlot.kind === 'structure' && (def.gameSlot.id === 'bridge' || def.gameSlot.id === 'gatehouse')
            ? 'Span/width runs along +X/-X axis, front faces +Z.'
            : 'Front faces +Z.';
        const userPrompt = [
          `Create a complete 3D voxel ${def.kind} asset for game slot "${def.id}" (${def.label.en} / ${def.label.id}).`,
          `Theme / Visual Direction: ${batchStylePrompt.trim() || 'Classic Three Kingdoms Han Dynasty style'}.`,
          `Constraints: maxHeight=${def.maxHeight} voxels, required animations=[${animHint}]. ${orientHint}`,
          def.note ? `Rig/Design note: ${def.note}` : '',
          `Return ONLY valid raw JSON matching the exact schema.`,
        ].filter(Boolean).join('\n');

        try {
          const raw = await chatVoxelLLM(
            settings,
            [
              { role: 'system', content: sysPrompt },
              { role: 'user', content: userPrompt },
            ],
            ctrl.signal,
          );
          const parsed = extractCharacterJSON(raw);
          const { character } = repairCharacter(parsed, genKind);
          if (!character) throw new Error('JSON tidak valid');

          setAssetKind(genKind);
          setSlotChoice(def.id);
          setLibName(`${def.label.en} (${selectedThemeId})`);
          setCurrent(character);
          setPreviewAnim('idle');

          const entry: VoxelLibraryEntry = {
            id: uid(),
            name: `${def.label.en} (${selectedThemeId})`,
            at: Date.now(),
            character,
            assetKind: genKind,
            themeId: selectedThemeId,
            registryId: def.id,
            gameSlot: def.gameSlot,
          };
          workingEntries = [entry, ...workingEntries.filter((e) => e.registryId !== def.id)].slice(0, 200);
          setLibrary(workingEntries);
          await saveServerVoxelTheme(selectedThemeId, {
            name: displayName,
            entries: workingEntries,
            activate: false,
          });
          okCount += 1;
          setBatchStatuses((prev) => ({ ...prev, [def.id]: 'done' }));
        } catch (err) {
          if (ctrl.signal.aborted) break;
          setBatchStatuses((prev) => ({ ...prev, [def.id]: 'error' }));
          pushSystem(`Batch [${def.id}] ${L('gagal', 'failed')}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      setBatchProgress({ done: targets.length, total: targets.length, currentId: '' });
      await refreshServerThemes(selectedThemeId);
      pushSystem(
        `${L('Batch AI selesai', 'AI Batch finished')}: ${okCount}/${targets.length} ${L('aset tersimpan ke tema', 'assets saved to theme')} "${selectedThemeId}".`,
      );
      if (okCount > 0) soundFX.playHorn();
    } finally {
      setBatchRunning(false);
      batchAbortRef.current = null;
    }
  };

  /** Bake ALL 36 game assets (selected theme overrides + defaults) into ONE 4096x4096 1:1 voxel atlas & publish to server! */
  const [exportingAtlas, setExportingAtlas] = useState(false);
  const bakeAndPublishServerAtlas = async (alsoDownloadLocal: boolean) => {
    if (exportingAtlas) return;
    setExportingAtlas(true);
    setAtlasBakeStatus(`0/${VOXEL_ASSET_REGISTRY.length}`);
    try {
      const { canvas, manifest } = await bakeDefaultThemeAtlas(1.0, library, (done, total, id) => {
        setAtlasBakeStatus(`${done}/${total} · ${id}`);
      });
      const pngDataUrl = canvas.toDataURL('image/png');
      if (alsoDownloadLocal) {
        download(pngDataUrl, 'voxel-default-atlas.png');
        downloadText(JSON.stringify(manifest, null, 2), 'voxel-default-atlas.json');
      } else {
        await saveServerVoxelThemeAtlas(selectedThemeId, {
          manifest,
          pngDataUrl,
          activate: true,
        });
        await refreshServerThemes(selectedThemeId);
      }
      pushSystem(
        alsoDownloadLocal
          ? L('Atlas 4096×4096 (1:1 voxel, siap zoom 400%) diunduh (PNG+JSON).', '4096×4096 atlas (1:1 voxel, 400% zoom ready) downloaded (PNG+JSON).')
          : `${L('Atlas 4096×4096 dibake ke server & diaktifkan untuk tema', '4096×4096 atlas baked to server & activated for theme')} "${selectedThemeId}" (${manifest.registryIds.length}/${VOXEL_ASSET_REGISTRY.length} aset).`,
      );
      soundFX.playHorn();
    } catch (err) {
      pushSystem(`${L('Bake atlas gagal', 'Atlas bake failed')}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setExportingAtlas(false);
      setAtlasBakeStatus('');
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

      {/* Body: 3-column layout (Left: Chat Agent | Center: Preview + Bake | Right: Theme & Asset List) */}
      <div className="flex-1 min-h-0 grid lg:grid-cols-12">
        {/* Center (order-2 on desktop): preview + bake + json */}
        <div className="lg:col-span-5 lg:order-2 overflow-y-auto p-3 space-y-3 min-h-0">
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
              <canvas ref={canvasRef} width={480} height={480} style={{ imageRendering: 'pixelated' }} className="w-full max-w-[440px] mx-auto block aspect-square pixel-canvas" />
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

          {/* JSON editor (collapsed by default to avoid lag on large voxel models) */}
          <section className="imperial-panel p-4 rounded-sm space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="font-display text-xs font-bold text-[#F5DFAD]">Specimen JSON {L('(edit manual / revisi tanpa AI)', '(manual edit / revision without AI)')}</h3>
              <div className="flex gap-1.5">
                {showJsonEditor && (
                  <>
                    <button onClick={applyJsonDraft} className="imperial-btn-primary px-2.5 py-1 text-[11px] rounded-sm">{L('Terapkan', 'Apply')}</button>
                    <button onClick={() => { void navigator.clipboard?.writeText(jsonDraft); pushSystem(L('JSON disalin ke clipboard', 'JSON copied to clipboard')); }} className="imperial-btn px-2.5 py-1 text-[11px] rounded-sm">{L('Salin', 'Copy')}</button>
                  </>
                )}
                <button
                  onClick={() => setShowJsonEditor((v) => !v)}
                  className="imperial-btn px-2.5 py-1 text-[11px] rounded-sm"
                >
                  {showJsonEditor ? L('Tutup Editor', 'Hide Editor') : L('Buka Editor JSON', 'Open JSON Editor')}
                </button>
              </div>
            </div>
            {showJsonEditor && (
              <>
                <textarea value={jsonDraft} onChange={(e) => setJsonDraft(e.target.value)} spellCheck={false} className="w-full h-56 imperial-inset p-2.5 text-[10px] font-mono-num rounded-sm leading-snug" />
                {jsonError && <p className="text-[11px] text-[#F08A7A] break-words">{jsonError}</p>}
                <p className="text-[10px] text-[#8F7C62]">{L('Repair otomatis: layer dipad/trim ke ukuran persis, part wajib hilang dibuat minimal/mirror, animasi wajib ditambah kosong.', 'Auto-repair: layers padded/trimmed to exact size, missing required parts synthesized/mirrored, missing animations added empty.')}</p>
              </>
            )}
          </section>
        </div>

        {/* Right (order-3 on desktop): Server Voxel Themes & Always-Visible Asset List */}
        <div className="lg:col-span-3 lg:order-3 overflow-y-auto p-3 space-y-3 min-h-0 border-t lg:border-t-0 lg:border-l border-[#594126] bg-[#1A120A]">
          <section className="imperial-panel p-3 rounded-sm space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="font-display text-xs font-bold text-[#F5DFAD] flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5 text-[#D4A13E]" /> {L('Tema Voxel Server (Tersinkron lintas PC)', 'Server Voxel Themes (Synced across PCs)')}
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

            {/* Switch, Activate, Delete Theme */}
            <div className="flex gap-2 flex-wrap items-center">
              <select
                value={selectedThemeId}
                disabled={themeBusy}
                onChange={(e) => void loadThemeEntries(e.target.value)}
                className="imperial-inset px-2.5 py-1.5 text-xs rounded-sm text-[#F5DFAD] min-w-[180px]"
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
                className="imperial-btn-primary px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1 disabled:opacity-40"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{selectedThemeId === activeThemeId ? L('Sedang Aktif', 'Currently Active') : L('Aktifkan ke Game', 'Set Active for Game')}</span>
              </button>

              {selectedThemeId !== 'default' && (
                <button
                  onClick={() => void deleteSelectedTheme()}
                  disabled={themeBusy}
                  className="imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1 text-[#F0A698] disabled:opacity-40"
                  title={L('Hapus tema ini dari server', 'Delete this theme from server')}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{L('Hapus Tema', 'Delete Theme')}</span>
                </button>
              )}

              <button
                onClick={() => void refreshServerThemes(selectedThemeId)}
                disabled={themeBusy}
                className="imperial-btn px-2 py-1.5 text-xs rounded-sm flex items-center gap-1"
                title={L('Muat ulang dari server', 'Reload from server')}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${themeBusy ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Create New Server Theme (e.g. "xxx") */}
            <div className="flex gap-2 flex-wrap items-center">
              <input
                value={newThemeName}
                onChange={(e) => setNewThemeName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void createServerTheme(); }}
                placeholder={L('Nama tema baru… mis. "xxx" atau "musim-salju"', 'New theme name… e.g. "xxx" or "winter-siege"')}
                className="flex-1 imperial-inset px-2.5 py-1.5 text-xs rounded-sm min-w-[200px]"
              />
              <button
                onClick={() => void createServerTheme()}
                disabled={themeBusy || !slugifyThemeId(newThemeName)}
                className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5 text-[#D4A13E]" />
                <span>{L('Buat Tema di Server', 'Create Server Theme')}</span>
              </button>
            </div>

            <div className="flex gap-2 flex-wrap border-t border-[#47331F] pt-2.5">
              <button onClick={() => void buildDefaultTheme()} disabled={themeBusy || batchRunning} className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-40">
                <Sparkles className="w-3.5 h-3.5" /> {L(`Isi ${VOXEL_ASSET_REGISTRY.length} Aset Bawaan ke "${selectedThemeId}"`, `Populate ${VOXEL_ASSET_REGISTRY.length} Default Assets into "${selectedThemeId}"`)}
              </button>
              <button onClick={() => void bakeAndPublishServerAtlas(false)} disabled={exportingAtlas || batchRunning} className="imperial-btn-primary px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-50 font-bold">
                <Layers className="w-3.5 h-3.5" /> {exportingAtlas ? `${L('Baking Atlas 4096²', 'Baking 4096² Atlas')} ${atlasBakeStatus}` : L('Bake Semua ke Server (1 Atlas 4096²)', 'Bake All to Server (1 4096² Atlas)')}
              </button>
              <button onClick={() => void bakeAndPublishServerAtlas(true)} disabled={exportingAtlas || batchRunning} className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-50">
                <Download className="w-3.5 h-3.5" /> {L('Unduh Atlas (.png/.json)', 'Download Atlas (.png/.json)')}
              </button>
              {legacyLocalCount > 0 && (
                <button onClick={() => void importLegacyLocalLibrary()} disabled={themeBusy} className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-40">
                  <Upload className="w-3.5 h-3.5 text-[#D4A13E]" /> {L(`Impor ${legacyLocalCount} Aset dari Browser`, `Import ${legacyLocalCount} Browser Assets`)}
                </button>
              )}
            </div>

            {/* Batch All-Assets Generator Workflow */}
            <div className="border border-[#594126] bg-[#160F09] rounded-sm p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="font-display text-xs font-bold text-[#E6BA64] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  {L(`Alur Kerja Batch: Buat Semua ${VOXEL_ASSET_REGISTRY.length} Aset Game Sekaligus`, `Batch Workflow: Generate All ${VOXEL_ASSET_REGISTRY.length} Game Assets at Once`)}
                </h4>
                <span className="text-[10px] font-mono-num text-[#B6A489]">
                  {savedRegistryIds.size}/{VOXEL_ASSET_REGISTRY.length} {L('tersimpan di tema', 'saved in theme')}
                </span>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-[#D6C5AA] block">
                  {L('Prompt Gaya Global Tema (dipakai AI untuk seluruh aset):', 'Global Theme Style Prompt (applied by AI to every slot):')}
                </label>
                <textarea
                  rows={2}
                  value={batchStylePrompt}
                  onChange={(e) => setBatchStylePrompt(e.target.value)}
                  disabled={batchRunning}
                  className="w-full imperial-inset px-2.5 py-1.5 text-xs rounded-sm resize-none"
                  placeholder={L('Misal: gaya dinasti Han baju zirah hitam-emas, genteng giok hijau, pohon pinus rimbun…', 'e.g. Han dynasty black-gold armor, green jade roof tiles, lush pine trees…')}
                />
              </div>

              <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                <span className="text-[#B6A489] font-bold">{L('Target:', 'Scope:')}</span>
                {(
                  [
                    ['all', L(`Semua (${VOXEL_ASSET_REGISTRY.length})`, `All (${VOXEL_ASSET_REGISTRY.length})`)],
                    ['missing', L('Slot Kosong Saja', 'Missing Only')],
                    ['military', L('Pasukan & Mesin (12)', 'Troops & Siege (12)')],
                    ['buildings', L('Bangunan & Tembok (15)', 'Buildings & Walls (15)')],
                    ['nature', L('Pohon & Alam (9)', 'Trees & Nature (9)')],
                  ] as const
                ).map(([sId, sLabel]) => (
                  <button
                    key={sId}
                    onClick={() => setBatchScope(sId)}
                    disabled={batchRunning}
                    className={`px-2 py-1 rounded-sm ${batchScope === sId ? 'imperial-btn-primary' : 'imperial-btn'}`}
                  >
                    {sLabel}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 max-h-40 overflow-y-auto imperial-inset p-1.5 rounded-sm">
                {VOXEL_ASSET_REGISTRY.map((d) => {
                  const isSelected = batchTargetIds.includes(d.id);
                  const isSaved = savedRegistryIds.has(d.id);
                  const st = batchStatuses[d.id];
                  return (
                    <div
                      key={d.id}
                      className={`flex items-center gap-1 px-1.5 py-1 rounded-sm text-[10px] border ${
                        st === 'running'
                          ? 'bg-[#3D2B14] border-[#FFE484] text-[#FFE484]'
                          : st === 'done'
                            ? 'bg-[#1D3520] border-[#54C77B] text-[#CFFFD8]'
                            : st === 'error'
                              ? 'bg-[#3B1815] border-[#E05242] text-[#FFB8B0]'
                              : isSelected
                                ? 'bg-[#261B12] border-[#6E5634] text-[#F3E2C1]'
                                : 'bg-[#18110B] border-transparent text-[#8F7C62]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={batchRunning}
                        onChange={() => toggleCustomBatchId(d.id)}
                        className="accent-[#D4A13E] shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() => loadRegistryPreset(d.id)}
                        className="flex-1 text-left truncate hover:underline"
                        title={`${d.id} — klik untuk preview bawaan`}
                      >
                        {lang === 'en' ? d.label.en : d.label.id}
                      </button>
                      {isSaved && (
                        <span className="text-[8px] px-1 rounded-sm bg-[#2D4B26] text-[#9EE896] shrink-0">
                          ✓
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {!batchRunning ? (
                  <button
                    onClick={() => void runBatchGenerateAI()}
                    disabled={batchTargetIds.length === 0 || busy}
                    className="imperial-btn-primary px-3.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 font-display font-bold disabled:opacity-40"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {L(`Generate ${batchTargetIds.length} Aset via AI`, `Generate ${batchTargetIds.length} Assets via AI`)}
                    </span>
                  </button>
                ) : (
                  <button
                    onClick={() => batchAbortRef.current?.abort()}
                    className="imperial-btn px-3.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 text-[#FF998A] border-[#E05242]"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>{L('Hentikan Batch', 'Stop Batch')}</span>
                  </button>
                )}
                <span className="text-[10px] text-[#B6A489] flex-1">
                  {batchRunning
                    ? `${L('Membuat', 'Generating')} ${batchProgress.done + 1}/${batchProgress.total}: ${batchProgress.currentId}…`
                    : L('1. Isi / Generate aset ke tema → 2. Klik "Bake Semua ke Server" → Game langsung pakai 1 atlas utuh.', '1. Populate / AI-generate slots → 2. Click "Bake All to Server" → Game loads 1 complete atlas.')}
                </span>
              </div>
            </div>

            <div className="flex gap-2 flex-wrap">
              <input value={libName} onChange={(e) => setLibName(e.target.value)} placeholder={current.name ?? 'Voxel'} className="flex-1 imperial-inset px-2.5 py-1.5 text-xs rounded-sm min-w-[140px]" />
              <select value={slotChoice} onChange={(e) => setSlotChoice(e.target.value)} title={L('ID slot game: simpan ke tema server untuk mengganti aset game', 'Game slot ID: save to server theme to replace in-game asset')} className="imperial-inset px-2 py-1.5 text-xs rounded-sm text-[#F5DFAD] max-w-[240px]">
                <option value="none">— {L('Tidak dipasang ke game', 'Not plugged into game')} —</option>
                {VOXEL_ASSET_REGISTRY.map((d) => (
                  <option key={d.id} value={d.id}>{d.id} · {lang === 'en' ? d.label.en : d.label.id}</option>
                ))}
              </select>
              <button onClick={() => void saveToLibrary()} disabled={themeBusy || batchRunning} className="imperial-btn-primary px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-40">
                <Save className="w-3.5 h-3.5" /> {L('Simpan ke Tema', 'Save to Theme')}
              </button>
            </div>
            <p className="text-[10px] text-[#8F7C62]">{L('Semua specimen, override, & atlas 4096×4096 tersimpan di server (data/voxel-themes/) sehingga otomatis terbawa antar PC & sesi tanpa baking ulang saat main.', 'All theme specimens, overrides, and 4096×4096 baked atlases are saved on the server (data/voxel-themes/) so they persist across PCs & load instantaneously in-game.')}</p>
            {library.length === 0 && (
              <p className="text-[11px] text-[#8F7C62]">
                {selectedThemeId === 'default'
                  ? L(`Menggunakan ${VOXEL_ASSET_REGISTRY.length} aset Default bawaan (belum ada override tersimpan di tema "default"). Klik "Isi ${VOXEL_ASSET_REGISTRY.length} Aset Bawaan" bila ingin mengeditnya.`, `Using the ${VOXEL_ASSET_REGISTRY.length} builtin Default assets (no overrides saved yet). Click "Populate ${VOXEL_ASSET_REGISTRY.length} Default Assets" to customize them.`)
                  : L(`Tema "${selectedThemeId}" belum memiliki override khusus (slot kosong otomatis memakai Default).`, `Theme "${selectedThemeId}" has no custom overrides yet (empty slots fall back to Default).`)}
              </p>
            )}
            <div className="space-y-1.5 max-h-[52vh] overflow-y-auto pr-1">
              {library.map((e) => (
                <div
                  key={e.id}
                  onClick={() => loadLibraryEntry(e)}
                  className={`flex items-center gap-2 imperial-inset px-2.5 py-1.5 rounded-sm text-[11px] cursor-pointer hover:border-[#D4A13E]/60 transition-colors ${
                    current.name === e.character.name ? 'border-[#D4A13E] bg-[#2D2013]' : ''
                  }`}
                >
                  {e.sheetDataUrl && <img src={e.sheetDataUrl} alt="" className="w-8 h-8 object-contain shrink-0" />}
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-[#F5DFAD] truncate">{e.name}</div>
                    <div className="text-[#8F7C62] text-[10px] truncate">{Object.keys(e.character.parts ?? {}).length} parts{e.registryId ? ` · ${e.registryId}` : e.gameSlot ? ` · ${slotLabel(e.gameSlot)}` : ''}</div>
                  </div>
                  <button
                    onClick={(ev) => { ev.stopPropagation(); void deleteLibraryEntry(e.id); }}
                    disabled={themeBusy}
                    className="imperial-btn px-1.5 py-1 text-[11px] rounded-sm disabled:opacity-40 shrink-0"
                    title="Delete"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Left (order-1 on desktop): chat agent */}
        <div
          className="lg:col-span-4 lg:order-1 flex flex-col min-h-[420px] lg:min-h-0 border-t lg:border-t-0 lg:border-r border-[#594126] bg-[#171008]"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); void addFiles(e.dataTransfer.files); }}
        >
          <div className="px-3 py-2 border-b border-[#594126] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-display text-sm font-bold text-[#F5DFAD] flex items-center gap-1.5 truncate">
                <Sparkles className="w-4 h-4 text-[#D4A13E] shrink-0" />
                {L('Chat Agent Voxel', 'Voxel Chat Agent')}
              </h2>
              <button
                onClick={() => setShowSettings((s) => !s)}
                className={`px-1.5 py-0.5 text-[10px] rounded-sm border shrink-0 ${
                  settings.baseUrl.trim() && settings.model.trim() && (settings.apiKey.trim() || /localhost|127\.0\.0\.1/.test(settings.baseUrl))
                    ? 'bg-[#1F341D] border-[#7EE092]/50 text-[#A7F3B5]'
                    : 'bg-[#3A2714] border-[#E6BA64]/60 text-[#F5DFAD]'
                }`}
              >
                {settings.baseUrl.trim() && settings.model.trim() && (settings.apiKey.trim() || /localhost|127\.0\.0\.1/.test(settings.baseUrl))
                  ? 'AI Siap'
                  : L('Atur API Key', 'Set API Key')}
              </button>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button onClick={() => setShowChatGuide((g) => !g)} className="imperial-btn px-2 py-1 text-[10px] rounded-sm">
                {showChatGuide ? L('Tutup Panduan', 'Hide Guide') : L('? Panduan', '? Guide')}
              </button>
              <button onClick={() => { setMessages([{ id: uid(), role: 'system', at: Date.now(), text: L('Percakapan dibersihkan. Aset aktif tetap siap direvisi.', 'Conversation cleared. Current asset stays ready for revision.') }]); }} className="imperial-btn px-2 py-1 text-[10px] rounded-sm flex items-center gap-1">
                <Trash2 className="w-3 h-3" /> {L('Bersihkan', 'Clear')}
              </button>
            </div>
          </div>

          {showChatGuide && (
            <div className="px-3 py-2 bg-[#22170D] border-b border-[#3b2a18] text-[10px] text-[#D6C5AA] space-y-1 shrink-0">
              <div className="font-bold text-[#F5DFAD]">{L('Cara Pakai (3 Langkah):', 'How to Use (3 Steps):')}</div>
              <div>1. {L('Klik aset di panel kanan (atau pilih contoh di bawah) untuk dijadikan dasar.', 'Click an asset on the right (or pick a sample below) as a starting base.')}</div>
              <div>2. {L('Ketik perintah ubah/buat di chat (mis. "ganti helm jadi emas, baju merah") atau tempel gambar (Ctrl+V).', 'Type an edit/create prompt in chat (e.g. "gold helmet, red armor") or paste an image (Ctrl+V).')}</div>
              <div>3. {L('Hasil langsung tampil di Preview tengah → klik "Simpan ke Tema" & "Bake Semua ke Server" di kanan.', 'Result appears in the center Preview → click "Save to Theme" & "Bake All to Server" on the right.')}</div>
            </div>
          )}

          <div className="px-3 py-2 flex gap-1.5 items-center border-b border-[#3b2a18] shrink-0">
            <button onClick={() => setAssetKind('character')} className={`px-2 py-1 text-[11px] rounded-sm ${assetKind === 'character' ? 'imperial-btn-primary' : 'imperial-btn'}`}>{L('Karakter', 'Char')}</button>
            <button onClick={() => setAssetKind('prop')} className={`px-2 py-1 text-[11px] rounded-sm ${assetKind === 'prop' ? 'imperial-btn-primary' : 'imperial-btn'}`}>{L('Properti', 'Prop')}</button>
            <select
              value=""
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                if (v.startsWith('char:')) loadSample(v.slice(5) as SampleVariant);
                else if (v.startsWith('prop:')) loadPropSample(v.slice(5) as PropSampleVariant);
                else if (v.startsWith('reg:')) loadRegistryPreset(v.slice(4));
              }}
              className="flex-1 min-w-0 imperial-inset px-2 py-1 text-[11px] rounded-sm text-[#F5DFAD]"
            >
              <option value="">{L('— Muat Contoh Cepat —', '— Load Quick Sample —')}</option>
              {assetKind === 'character' ? (
                <>
                  <option value="char:spearman">Shu Spearman</option>
                  <option value="char:archer">Wei Archer</option>
                  <option value="char:shieldman">Wu Shieldman</option>
                  <option value="char:halberdier">Halberdier</option>
                  <option value="char:crossbowman">Crossbowman</option>
                  <option value="char:fire_archer">Fire Archer</option>
                  <option value="char:heavy_cavalry">Kavaleri Berat</option>
                  <option value="char:horse_archer">Pemanah Berkuda</option>
                </>
              ) : (
                <>
                  <option value="prop:pine">Pinus</option>
                  <option value="prop:sakura">Sakura</option>
                  <option value="prop:house">Rumah</option>
                  <option value="prop:tower">Menara</option>
                  <option value="prop:grass">Rumput</option>
                  <option value="prop:rock">Batu</option>
                  <option value="prop:rockCluster">Gugusan Batu</option>
                  <option value="prop:wall">Tembok</option>
                  <option value="prop:wallCorner">Sudut Tembok</option>
                  <option value="reg:structure.rice_paddy">Sawah</option>
                  <option value="reg:siege.trebuchet">Trebuchet</option>
                  <option value="reg:siege.siege_tower">Tabib / Medic</option>
                  <option value="reg:siege.battering_ram">Balista</option>
                  <option value="reg:siege.ladder_crew">Tangga</option>
                </>
              )}
            </select>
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
            <div className="flex gap-1 flex-wrap">
              {[
                L('Ganti zirah jadi warna emas & merah', 'Change armor to gold & red'),
                L('Tambah perisai besar & helm berbulu', 'Add large shield & plumed helmet'),
                L('Ubah gaya jadi tema Mars futuristik', 'Restyle as futuristic Mars theme'),
              ].map((promptTxt) => (
                <button
                  key={promptTxt}
                  onClick={() => setInput(promptTxt)}
                  className="px-2 py-0.5 text-[10px] rounded-sm bg-[#251A10] hover:bg-[#352617] border border-[#594126] text-[#D6C5AA]"
                >
                  + {promptTxt}
                </button>
              ))}
            </div>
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
