import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Layers, Loader2, Music, Package } from 'lucide-react';
import type { VoxelThemeSummary } from '../lib/voxelThemes';
import type { LanguageMode } from '../types/game';

const STORAGE_KEY = 'battle2.launchBuildConfig.v1';

interface BuildConfigState {
  themes: string[];
  activeThemeId: string;
  includeMusic: boolean;
  includeDepth: boolean;
}

const DEFAULT_CONFIG: BuildConfigState = {
  themes: [],
  activeThemeId: '',
  includeMusic: true,
  includeDepth: true,
};

function loadConfig(): BuildConfigState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const p = JSON.parse(raw) as Partial<BuildConfigState>;
    return {
      themes: Array.isArray(p.themes) ? p.themes.filter((x): x is string => typeof x === 'string') : [],
      activeThemeId: typeof p.activeThemeId === 'string' ? p.activeThemeId : '',
      includeMusic: p.includeMusic !== false,
      includeDepth: p.includeDepth !== false,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

interface BuildJob {
  id: string;
  status: 'running' | 'done' | 'error';
  startedAt: number;
  finishedAt?: number;
  themes: string[];
  activeThemeId: string;
  includeMusic: boolean;
  includeDepth: boolean;
  log: string[];
  error?: string;
  zipSize?: number;
}

interface BuildConfigPanelProps {
  lang: LanguageMode;
  themes: VoxelThemeSummary[];
  themesReady: boolean;
  activeThemeId: string;
}

/**
 * Panel konfigurasi build launch (ZIP siap itch.io): pilih tema / aset tema
 * yang di-include, pilih tema default saat game dibuka, lalu jalankan
 * scripts/build-launch.sh lewat POST /api/build-launch dan unduh ZIP-nya.
 */
export function BuildConfigPanel({ lang, themes, themesReady, activeThemeId }: BuildConfigPanelProps) {
  const isId = lang === 'id';
  const T = (idText: string, enText: string) => (isId ? idText : enText);
  const [config, setConfig] = useState<BuildConfigState>(loadConfig);
  const [job, setJob] = useState<BuildJob | null>(null);
  const [starting, setStarting] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  const available = useMemo(() => themes.filter((t) => t.hasBakedAtlas === true), [themes]);
  const availableIds = useMemo(() => new Set(available.map((t) => t.id)), [available]);

  // Saat daftar tema datang: buang pilihan lama yang tidak tersedia lagi,
  // dan beri pilihan awal = tema aktif (atau tema pertama yang siap).
  useEffect(() => {
    if (themes.length === 0) return;
    setConfig((prev) => {
      let selected = prev.themes.filter((id) => availableIds.has(id));
      if (selected.length === 0) {
        const preferred = availableIds.has(activeThemeId) ? activeThemeId : available[0]?.id;
        if (preferred) selected = [preferred];
      }
      const nextActive = selected.includes(prev.activeThemeId) ? prev.activeThemeId : selected[0] ?? '';
      if (nextActive === prev.activeThemeId && selected.join('|') === prev.themes.join('|')) return prev;
      return { ...prev, themes: selected, activeThemeId: nextActive };
    });
  }, [themes, available, availableIds, activeThemeId]);

  // Simpan pilihan di localStorage supaya tidak hilang saat refresh.
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // storage penuh / tidak tersedia: abaikan
    }
  }, [config]);

  // Sinkronkan status job saat panel dibuka (bisa lanjut setelah refresh).
  useEffect(() => {
    let alive = true;
    void fetch('/api/build-launch/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { job?: BuildJob } | null) => {
        if (alive && d?.job) setJob(d.job);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const jobId = job?.id;
  const jobStatus = job?.status;
  // Polling log build selama status masih running.
  useEffect(() => {
    if (!jobId || jobStatus !== 'running') return;
    const timer = window.setInterval(() => {
      void fetch('/api/build-launch/status')
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { job?: BuildJob } | null) => {
          if (d?.job) setJob(d.job);
        })
        .catch(() => {});
    }, 1000);
    return () => window.clearInterval(timer);
  }, [jobId, jobStatus]);

  const running = job?.status === 'running' || starting;
  const selectedThemes = config.themes.filter((id) => availableIds.has(id));

  const toggleTheme = (id: string) => {
    if (running) return;
    setConfig((prev) => {
      const has = prev.themes.includes(id);
      const nextThemes = has ? prev.themes.filter((x) => x !== id) : [...prev.themes, id];
      const nextActive = nextThemes.includes(prev.activeThemeId) ? prev.activeThemeId : nextThemes[0] ?? '';
      return { ...prev, themes: nextThemes, activeThemeId: nextActive };
    });
  };

  const selectAllThemes = () => {
    if (running) return;
    const all = available.map((t) => t.id);
    setConfig((prev) => ({
      ...prev,
      themes: all,
      activeThemeId: all.includes(prev.activeThemeId) ? prev.activeThemeId : all[0] ?? '',
    }));
  };

  const clearThemes = () => {
    if (running) return;
    setConfig((prev) => ({ ...prev, themes: [], activeThemeId: '' }));
  };

  const startBuild = async () => {
    if (selectedThemes.length === 0 || running) return;
    setRequestError(null);
    setStarting(true);
    try {
      const res = await fetch('/api/build-launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          themes: selectedThemes,
          activeThemeId: config.activeThemeId,
          includeMusic: config.includeMusic,
          includeDepth: config.includeDepth,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { job?: BuildJob; error?: string };
      if (payload.job && (res.ok || res.status === 409)) {
        setJob(payload.job);
      } else {
        throw new Error(payload.error || `HTTP ${res.status}`);
      }
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : String(err));
    } finally {
      setStarting(false);
    }
  };

  const zipMb = job?.zipSize ? (job.zipSize / 1048576).toFixed(1) : null;
  const logTail = job ? job.log.slice(-14) : [];

  return (
    <section className="imperial-panel rounded-sm px-4 py-3 h-full flex flex-col">
      <div className="flex items-center justify-center gap-2 mb-1.5">
        <Package className="w-4 h-4 text-[#D4A13E]" />
        <h2 className="font-display text-sm font-bold text-[#F5DFAD]">
          {T('Konfigurasi Build (itch.io)', 'Build Config (itch.io)')}
        </h2>
      </div>
      <p className="text-[11px] text-[#C7B497] text-center mb-2 leading-snug">
        {T(
          'Pilih aset tema game yang di-include ke ZIP launch. JSON tema (build data di-strip) + atlas WebP selalu ikut.',
          'Choose which game theme assets go into the launch ZIP. Theme JSON (build data stripped) + WebP atlas are always included.',
        )}
      </p>

      <div className="flex items-center justify-between gap-2 mb-1 text-[10px] text-[#8F7C62]">
        <span>
          {T('Tema tersedia', 'Available themes')} ({available.length})
        </span>
        <span className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={selectAllThemes}
            disabled={running || available.length === 0}
            className="text-[10px] text-[#D4A13E] hover:text-[#F5DFAD] disabled:opacity-40 cursor-pointer"
          >
            {T('Pilih semua', 'Select all')}
          </button>
          <span>·</span>
          <button
            type="button"
            onClick={clearThemes}
            disabled={running || config.themes.length === 0}
            className="text-[10px] text-[#D4A13E] hover:text-[#F5DFAD] disabled:opacity-40 cursor-pointer"
          >
            {T('Kosongkan', 'Clear')}
          </button>
        </span>
      </div>

      {!themesReady ? (
        <div className="imperial-inset rounded-sm p-2 text-[11px] text-[#8F7C62]">
          {T('Memuat daftar tema…', 'Loading themes…')}
        </div>
      ) : (
        <div className="imperial-inset rounded-sm p-1 max-h-44 overflow-y-auto space-y-0.5">
          {themes.map((t) => {
            const buildable = t.hasBakedAtlas === true;
            const checked = buildable && config.themes.includes(t.id);
            const info = buildable
              ? [
                  `${t.entryCount} ${T('aset', 'assets')}`,
                  t.hasDepthAtlas ? 'depth atlas ✓' : T('tanpa depth atlas', 'no depth atlas'),
                  (t.musicSlots?.length ?? 0) > 0
                    ? `musik ${t.musicSlots!.length}/4`
                    : T('tanpa musik', 'no music'),
                ].join(' · ')
              : T('atlas belum dibake — tidak bisa di-include', 'atlas not baked — cannot be included');
            return (
              <label
                key={t.id}
                title={`${t.id} — ${info}`}
                className={`flex items-center gap-1.5 px-1.5 py-1 rounded-sm text-[11px] ${
                  buildable ? 'cursor-pointer hover:bg-[#2A2014]' : 'opacity-50 cursor-not-allowed'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!buildable || running}
                  onChange={() => toggleTheme(t.id)}
                  className="accent-[#E6BA64] shrink-0"
                />
                <span className="text-[#F5DFAD] truncate">{t.name}</span>
                <span className="text-[10px] text-[#8F7C62] font-mono truncate hidden sm:inline">{t.id}</span>
                <span
                  className={`ml-auto text-[10px] shrink-0 ${
                    buildable ? 'text-[#9BA88F]' : 'text-[#E08B6A]'
                  }`}
                >
                  {buildable ? `${t.entryCount}` : T('atlas belum ada', 'no atlas')}
                </span>
              </label>
            );
          })}
        </div>
      )}

      <div className="mt-2 grid grid-cols-1 sm:grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1 text-[11px]">
        <label className="text-[#C7B497]">
          {T('Tema aktif saat game dibuka', 'Default theme on launch')}
        </label>
        <select
          value={config.activeThemeId}
          onChange={(e) => setConfig((prev) => ({ ...prev, activeThemeId: e.target.value }))}
          disabled={selectedThemes.length === 0 || running}
          className="bg-[#12141a] border border-[#47331F] rounded-sm px-2 py-1 text-[#F5DFAD] text-[11px] disabled:opacity-50"
        >
          {selectedThemes.length === 0 && (
            <option value="">{T('Belum ada tema dipilih', 'No theme selected')}</option>
          )}
          {selectedThemes.map((id) => {
            const t = themes.find((x) => x.id === id);
            return (
              <option key={id} value={id}>
                {t?.name ?? id} ({id})
              </option>
            );
          })}
        </select>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#C7B497]">
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={config.includeMusic}
            disabled={running}
            onChange={(e) => setConfig((prev) => ({ ...prev, includeMusic: e.target.checked }))}
            className="accent-[#E6BA64]"
          />
          <Music className="w-3 h-3 text-[#D4A13E]" />
          <span>{T('Musik tema (OGG)', 'Theme music (OGG)')}</span>
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={config.includeDepth}
            disabled={running}
            onChange={(e) => setConfig((prev) => ({ ...prev, includeDepth: e.target.checked }))}
            className="accent-[#E6BA64]"
          />
          <Layers className="w-3 h-3 text-[#D4A13E]" />
          <span>{T('Atlas depth WebP', 'Depth atlas WebP')}</span>
        </label>
      </div>

      <div className="mt-2.5 flex items-center justify-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => void startBuild()}
          disabled={selectedThemes.length === 0 || running}
          className="imperial-btn-primary px-4 py-1.5 text-xs rounded-sm font-bold flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Package className="w-3.5 h-3.5" />}
          <span>
            {running
              ? T('Membangun ZIP…', 'Building ZIP…')
              : T('Build ZIP itch.io', 'Build itch.io ZIP')}
          </span>
        </button>
        {job?.status === 'done' && (
          <a
            href="/api/build-launch/zip"
            target="_blank"
            rel="noopener noreferrer"
            className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-[#7EE092]" />
            <span>
              {T('Unduh ZIP', 'Download ZIP')}
              {zipMb ? ` (${zipMb} MB)` : ''}
            </span>
          </a>
        )}
      </div>

      {requestError && (
        <div className="mt-1.5 text-[11px] text-[#FCA5A5] flex items-start gap-1">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{requestError}</span>
        </div>
      )}
      {job?.status === 'error' && (
        <div className="mt-1.5 text-[11px] text-[#FCA5A5] flex items-start gap-1">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{job.error ?? T('Build gagal.', 'Build failed.')}</span>
        </div>
      )}
      {job?.status === 'done' && (
        <div className="mt-1.5 text-[11px] text-[#7EE092] flex items-start gap-1">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>
            {T(
              `Selesai — ${job.themes.length} tema di-include. File battle2-launch.zip ada di root project, siap upload ke itch.io.`,
              `Done — ${job.themes.length} theme(s) included. battle2-launch.zip is in the project root, ready to upload to itch.io.`,
            )}
          </span>
        </div>
      )}
      {job && logTail.length > 0 && (
        <pre className="mt-1.5 max-h-24 overflow-auto imperial-inset rounded-sm p-1.5 text-[10px] leading-snug text-[#A99B84] whitespace-pre-wrap">
          {logTail.join('\n')}
        </pre>
      )}
    </section>
  );
}
