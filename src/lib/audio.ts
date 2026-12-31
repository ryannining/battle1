// Synthesized Web Audio FX + SNES-style MIDI Music Engine
import {
  SnesMidiEngine,
  getBuiltinSong,
  normalizeCustomMidiSong,
  type SnesMidiSong,
  type SnesTrackId,
  type ThemeMusicPack,
  type ThemeMusicSlot,
} from './snesMidi';

export type { SnesTrackId, ThemeMusicPack, ThemeMusicSlot };

export type ThemeSfxSlot =
  | 'ranged'
  | 'melee'
  | 'heavyArtillery'
  | 'directArtillery'
  | 'horn'
  | 'drum'
  | 'collapse'
  | 'click';

export interface ThemeSfxLayer {
  kind: 'tone' | 'noise';
  wave?: OscillatorType;
  filter?: BiquadFilterType;
  fStart: number;
  fEnd?: number;
  q?: number;
  dur: number;
  delay?: number;
  gain?: number;
}

export interface ThemeSfxPatch {
  label?: string;
  /** Optional audio file in public/audio/ (e.g. "explosion.mp3" or "/audio/explosion.mp3"). */
  sample?: string;
  layers?: ThemeSfxLayer[];
}

export type ThemeSfxPack = Partial<Record<ThemeSfxSlot, ThemeSfxPatch>>;

const DEFAULT_PUBLIC_SFX_SAMPLES: Record<ThemeSfxSlot, string> = {
  ranged: 'arrow_shot.mp3',
  melee: 'sword_clash.mp3',
  heavyArtillery: 'explosion.mp3',
  directArtillery: 'arrow_shot.mp3',
  horn: 'war_horn.mp3',
  drum: 'war_drum.mp3',
  collapse: 'collapse.mp3',
  click: 'ui_click.mp3',
};

function resolvePublicAudioUrl(sample: string): string | null {
  const clean = sample.trim().replace(/^\.?\//, '').replace(/^audio\//, '');
  if (!clean || clean.includes('..') || clean.includes('/')) return null;
  return `./audio/${encodeURIComponent(clean)}`;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private midi = new SnesMidiEngine();
  private lastClashMs = 0;
  private lastShoutMs = 0;
  private lastChargeMs = 0;
  private lastLaserMs = 0;
  private lastLaserHitMs = 0;
  private lastGruntMs = 0;
  private lastDeathMs = 0;
  private lastSiegeDestroyMs = 0;
  private lastVolleyMs = 0;
  private lastPlasmaMs = 0;
  private lastSiegeHitMs = 0;
  /** Ryan 19 Des: jendela berjalan start voice SFX tempur (anggaran global). */
  private voiceStarts: number[] = [];
  private _muted = false;
  private _musicMuted = false;
  private _musicVolume = 0.5;
  /** Playback bed trim (-6 dB) so hot baked .wav tracks sit behind SFX without re-baking. */
  private static readonly MUSIC_WAV_TRIM = 0.5;
  private _sfxVolume = 0.85;
  private sfxGain: GainNode | null = null;
  private sfxReverbSend: GainNode | null = null;
  private musicWavGain: GainNode | null = null;
  private activeWavSource: AudioBufferSourceNode | null = null;
  private activeWavKey: string | null = null;
  private wavBufferCache = new Map<string, AudioBuffer | null>();
  private wavPlaySeq = 0;
  private sfxSampleCache = new Map<string, AudioBuffer | null>();
  private sfxSamplePending = new Map<string, Promise<AudioBuffer | null>>();
  private defaultSamplesPreloaded = false;
  private compressor: DynamicsCompressorNode | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;
  private themeMusic: Partial<Record<ThemeMusicSlot, SnesMidiSong>> = {};
  private themeSfx: ThemeSfxPack = {};
  private themeAudioTag = 'default';

  public setThemeAudio(
    music?: ThemeMusicPack | null,
    sfx?: ThemeSfxPack | null,
    themeTag = 'custom',
  ) {
    this.themeAudioTag = themeTag;
    const nextMusic: Partial<Record<ThemeMusicSlot, SnesMidiSong>> = {};
    if (music) {
      for (const slot of ['menu', 'battle', 'victory', 'defeat'] as const) {
        const song = normalizeCustomMidiSong(
          music[slot],
          `${themeTag}_${slot}`,
          slot === 'menu' || slot === 'battle',
        );
        if (song) nextMusic[slot] = song;
      }
    }
    this.themeMusic = nextMusic;
    this.themeSfx = sfx && typeof sfx === 'object' ? sfx : {};
    if (this.ctx) {
      this.preloadConfiguredSfxSamples(this.ctx);
    }
  }

  public hasThemeMusic(slot: ThemeMusicSlot): boolean {
    return Boolean(this.themeMusic[slot]);
  }

  public hasThemeSfx(slot: ThemeSfxSlot): boolean {
    const p = this.themeSfx[slot];
    return Boolean(p?.sample || p?.layers?.length);
  }

  private loadSfxSample(ctx: AudioContext, sample: string): AudioBuffer | null {
    const url = resolvePublicAudioUrl(sample);
    if (!url || typeof fetch === 'undefined') return null;
    if (this.sfxSampleCache.has(url)) return this.sfxSampleCache.get(url) ?? null;
    if (!this.sfxSamplePending.has(url)) {
      const p = fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((ab) => (ab ? ctx.decodeAudioData(ab) : null))
        .then((buf) => {
          this.sfxSampleCache.set(url, buf);
          return buf;
        })
        .catch(() => {
          this.sfxSampleCache.set(url, null);
          return null;
        })
        .finally(() => {
          this.sfxSamplePending.delete(url);
        });
      this.sfxSamplePending.set(url, p);
    }
    return null;
  }

  private preloadConfiguredSfxSamples(ctx: AudioContext) {
    for (const patch of Object.values(this.themeSfx)) {
      if (patch?.sample) this.loadSfxSample(ctx, patch.sample);
    }
    if (!this.defaultSamplesPreloaded) {
      this.defaultSamplesPreloaded = true;
      for (const sample of Object.values(DEFAULT_PUBLIC_SFX_SAMPLES)) {
        this.loadSfxSample(ctx, sample);
      }
    }
  }

  private playSfxSample(ctx: AudioContext, sample: string, vol: number, pan: number, varyPitch: boolean): boolean {
    const buf = this.loadSfxSample(ctx, sample);
    if (!buf) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (varyPitch) {
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.15, Math.min(1.2, vol * 0.72)), ctx.currentTime);
    src.connect(gain);
    this.connectWithPan(ctx, gain, pan);
    src.start(ctx.currentTime);
    return true;
  }

  public getCurrentMusicKey(): string | null {
    return this.midi.getCurrentTrack();
  }

  private resolveThemeMusicSlot(trackId: SnesTrackId): ThemeMusicSlot {
    if (trackId === 'victory') return 'victory';
    if (trackId === 'defeat') return 'defeat';
    if (trackId.startsWith('battle_')) return 'battle';
    return 'menu';
  }

  private playThemeSfxPatch(slot: ThemeSfxSlot, vol = 1.0, pan = 0): boolean {
    const patch = this.themeSfx[slot];
    const ctx = this.ensureContext();
    if (!ctx) return Boolean(patch);
    const varyPitch = slot === 'ranged' || slot === 'melee' || slot === 'heavyArtillery' || slot === 'directArtillery';

    if (patch?.sample && this.playSfxSample(ctx, patch.sample, vol, pan, varyPitch)) {
      return true;
    }

    const validLayers = Array.isArray(patch?.layers)
      ? patch.layers.slice(0, 6).filter(
          (l) => l && (l.kind === 'tone' || l.kind === 'noise') && typeof l.fStart === 'number' && Number.isFinite(l.fStart),
        )
      : [];

    if (validLayers.length === 0) {
      const fallbackSample = DEFAULT_PUBLIC_SFX_SAMPLES[slot];
      return fallbackSample ? this.playSfxSample(ctx, fallbackSample, vol, pan, varyPitch) : false;
    }

    const now = ctx.currentTime;
    const scale = Math.max(0.25, Math.min(1.4, vol));

    for (const layer of validLayers) {
      const start = now + Math.max(0, Math.min(0.6, layer.delay ?? 0));
      const dur = Math.max(0.02, Math.min(1.2, layer.dur || 0.14));
      const peak = Math.max(0.005, Math.min(0.45, layer.gain ?? 0.12)) * scale;
      const f0 = Math.max(20, Math.min(16000, layer.fStart));
      const f1 = Math.max(20, Math.min(16000, layer.fEnd ?? f0));

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, start);
      env.gain.linearRampToValueAtTime(peak, start + Math.min(0.015, dur * 0.25));
      env.gain.exponentialRampToValueAtTime(0.001, start + dur);

      if (layer.kind === 'noise') {
        const src = ctx.createBufferSource();
        src.buffer = this.getNoiseBuffer(ctx);
        const filt = ctx.createBiquadFilter();
        filt.type = layer.filter ?? 'bandpass';
        filt.frequency.setValueAtTime(f0, start);
        if (f1 !== f0) filt.frequency.exponentialRampToValueAtTime(f1, start + dur);
        filt.Q.value = Math.max(0.4, Math.min(12, layer.q ?? 2.0));
        src.connect(filt);
        filt.connect(env);
        this.connectWithPan(ctx, env, pan);
        src.start(start, Math.random() * 0.25, dur + 0.03);
      } else {
        const osc = ctx.createOscillator();
        osc.type = layer.wave ?? 'triangle';
        osc.frequency.setValueAtTime(f0, start);
        if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, start + dur);
        if (layer.filter) {
          const filt = ctx.createBiquadFilter();
          filt.type = layer.filter;
          filt.frequency.setValueAtTime(Math.max(80, f0 * 1.8), start);
          filt.Q.value = Math.max(0.4, Math.min(10, layer.q ?? 1.5));
          osc.connect(filt);
          filt.connect(env);
        } else {
          osc.connect(env);
        }
        this.connectWithPan(ctx, env, pan);
        osc.start(start);
        osc.stop(start + dur + 0.03);
      }
    }
    return true;
  }

  public previewThemeMusic(slot: ThemeMusicSlot, fallbackTrack: SnesTrackId) {
    const ctx = this.ensureContext(true);
    if (!ctx) return;
    this.midi.setMuted(this._muted || this._musicMuted);
    const custom = this.themeMusic[slot];
    if (custom) {
      this.midi.playCustomSong(custom, `custom:${this.themeAudioTag}:${slot}`);
    } else {
      this.midi.play(fallbackTrack);
    }
  }

  public previewSfx(slot: ThemeSfxSlot) {
    if (this.playThemeSfxPatch(slot, 1.0, 0)) return;
    switch (slot) {
      case 'ranged': this.playVolley(); break;
      case 'melee': this.playSwordClash(1.0); break;
      case 'heavyArtillery': this.playSiegeImpact(); break;
      case 'directArtillery': this.playVolley(); break;
      case 'horn': this.playHorn(); break;
      case 'drum': this.playDrum(); break;
      case 'collapse': this.playSiegeCollapse(); break;
      case 'click': this.playClick(); break;
    }
  }

  public get muted(): boolean {
    return this._muted;
  }

  public set muted(val: boolean) {
    this._muted = val;
    this.midi.setMuted(val || this._musicMuted);
    if (this.musicWavGain && this.ctx) {
      this.musicWavGain.gain.setTargetAtTime(val || this._musicMuted ? 0 : this._musicVolume * SoundEngine.MUSIC_WAV_TRIM, this.ctx.currentTime, 0.03);
    }
  }

  public get musicMuted(): boolean {
    return this._musicMuted;
  }

  public set musicMuted(val: boolean) {
    this._musicMuted = val;
    this.midi.setMuted(this._muted || val);
    if (this.musicWavGain && this.ctx) {
      this.musicWavGain.gain.setTargetAtTime(this._muted || val ? 0 : this._musicVolume * SoundEngine.MUSIC_WAV_TRIM, this.ctx.currentTime, 0.03);
    }
  }

  public get musicVolume(): number {
    return this._musicVolume;
  }

  public set musicVolume(val: number) {
    const v = Math.max(0, Math.min(1, Number.isFinite(val) ? val : 0.5));
    this._musicVolume = v;
    this.midi.setVolume(v);
    if (this.musicWavGain && this.ctx && !this._muted && !this._musicMuted) {
      this.musicWavGain.gain.setTargetAtTime(v * SoundEngine.MUSIC_WAV_TRIM, this.ctx.currentTime, 0.03);
    }
  }

  public get sfxVolume(): number {
    return this._sfxVolume;
  }

  public set sfxVolume(val: number) {
    const v = Math.max(0, Math.min(1, Number.isFinite(val) ? val : 0.85));
    this._sfxVolume = v;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    }
  }

  /**
   * Ryan 19 Des: battle intense bisa memicu puluhan play() per detik; tiap
   * play membuat 3-15 node WebAudio sehingga graph audio overload dan suara
   * TERSENDAT (dropout). Semua SFX pertempuran melewati anggaran global ini
   * (≈26 voice/dtk); horn/drum/click (suara perintah/UI yang jarang) bebas.
   */
  private admitVoice(maxPerWindow = 14): boolean {
    const now = performance.now();
    const arr = this.voiceStarts;
    // 500ms sliding window (effective ~28/s) so bursts recover quickly instead of causing silence gaps
    while (arr.length > 0 && now - arr[0] > 500) arr.shift();
    if (arr.length >= maxPerWindow) return false;
    arr.push(now);
    return true;
  }

  private ensureContext(allowMutedSfx = false): AudioContext | null {
    if (!allowMutedSfx && this._muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx) {
      if (!this.compressor) {
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.004;
        comp.release.value = 0.16;
        comp.connect(this.ctx.destination);
        this.compressor = comp;
      }
      if (!this.sfxGain) {
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this._sfxVolume;
        this.sfxGain.connect(this.compressor);
      if (!this.recordDest && typeof this.ctx.createMediaStreamDestination === 'function') {
        this.recordDest = this.ctx.createMediaStreamDestination();
        this.compressor.connect(this.recordDest);
      }
      }
      // Keep SFX bus zero-ConvolverNode so the audio thread never stalls during heavy battles
      this.sfxReverbSend = null;
      this.midi.bindContext(this.ctx, this.getNoiseBuffer(this.ctx));
      this.midi.setVolume(this._musicVolume);
      this.preloadConfiguredSfxSamples(this.ctx);
    }
    return this.ctx;
  }

  public playMusic(trackId: SnesTrackId) {
    const ctx = this.ensureContext(true);
    if (!ctx) return;
    this.midi.setMuted(this._muted || this._musicMuted);
    const slot = this.resolveThemeMusicSlot(trackId);
    const wavKey = `${this.themeAudioTag}:${slot}`;

    if (this.activeWavSource && this.activeWavKey === wavKey) {
      return;
    }

    // Ryan 22 Des 2026: MIDI live OFF — game selalu pakai WAV hasil baking.
    // Kalau WAV slot ini belum ada, musik diam (tidak fallback ke MIDI live).
    this.midi.stop();
    if (this.wavBufferCache.has(wavKey)) {
      const cached = this.wavBufferCache.get(wavKey);
      if (cached) {
        this.startWavBuffer(ctx, cached, wavKey, slot !== 'victory' && slot !== 'defeat');
      }
      return;
    }

    // Cari audio hasil baking (server .ogg; static launch .ogg lalu fallback .wav lama).
    const seq = ++this.wavPlaySeq;
    this.stopWavMusic();
    if (typeof fetch === 'undefined') return;
    const staticBase = `./voxel-themes/${encodeURIComponent(this.themeAudioTag)}.music.${slot}`;
    const urls = [
      `/api/voxel-themes/${encodeURIComponent(this.themeAudioTag)}/music/${slot}.ogg`,
      `${staticBase}.ogg`,
      `/api/voxel-themes/${encodeURIComponent(this.themeAudioTag)}/music/${slot}.wav`,
      `${staticBase}.wav`,
    ];
    const fetchFirstAudio = async (): Promise<Response | null> => {
      for (const url of urls) {
        try {
          const res = await fetch(url);
          if (res.ok) return res;
        } catch {
          /* try next */
        }
      }
      return null;
    };
    void fetchFirstAudio()
      .then((res) => (res ? res.arrayBuffer() : null))
      .then((ab) => (ab ? ctx.decodeAudioData(ab) : null))
      .then((buf) => {
        this.wavBufferCache.set(wavKey, buf);
        if (buf && seq === this.wavPlaySeq) {
          this.midi.stop();
          this.startWavBuffer(ctx, buf, wavKey, slot !== 'victory' && slot !== 'defeat');
        }
      })
      .catch(() => {
        this.wavBufferCache.set(wavKey, null);
      });
  }

  private startWavBuffer(ctx: AudioContext, buf: AudioBuffer, key: string, loop: boolean) {
    this.stopWavMusic();
    this.midi.stop();
    if (!this.musicWavGain) {
      this.musicWavGain = ctx.createGain();
      this.musicWavGain.connect(ctx.destination);
    }
    const targetGain = this._muted || this._musicMuted ? 0 : this._musicVolume * SoundEngine.MUSIC_WAV_TRIM;
    this.musicWavGain.gain.setValueAtTime(targetGain, ctx.currentTime);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = loop;
    src.connect(this.musicWavGain);
    src.start(0);
    src.onended = () => {
      if (this.activeWavSource === src) {
        this.activeWavSource = null;
        this.activeWavKey = null;
      }
    };
    this.activeWavSource = src;
    this.activeWavKey = key;
  }

  private stopWavMusic() {
    if (this.activeWavSource) {
      try { this.activeWavSource.stop(); } catch { /* ignore */ }
      try { this.activeWavSource.disconnect(); } catch { /* ignore */ }
      this.activeWavSource = null;
      this.activeWavKey = null;
    }
  }

  public stopMusic() {
    this.wavPlaySeq++;
    this.stopWavMusic();
    this.midi.stop();
  }

  public isMusicPlaying(): boolean {
    return Boolean(this.activeWavSource) || this.midi.isPlaying();
  }

  /**
   * Renders all 4 theme music slots offline to 16-bit PCM stereo WAV and uploads
   * them; server directly encodes each track to
   * `data/voxel-themes/<themeId>.music.<slot>.ogg` via ffmpeg.
   */
  public async bakeThemeMusicToServer(
    themeId: string,
    onProgress?: (slot: ThemeMusicSlot, idx: number, total: number) => void,
  ): Promise<{ saved: string[]; totalBytes: number }> {
    const slots: ThemeMusicSlot[] = ['menu', 'battle', 'victory', 'defeat'];
    const fallbackTracks: Record<ThemeMusicSlot, SnesTrackId> = {
      menu: 'menu_three_kingdoms',
      battle: 'battle_three_kingdoms',
      victory: 'victory',
      defeat: 'defeat',
    };
    const saved: string[] = [];
    let totalBytes = 0;
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      onProgress?.(slot, i + 1, slots.length);
      const song = this.themeMusic[slot] ?? getBuiltinSong(fallbackTracks[slot]);
      const { dataUrl, bytes } = await SnesMidiEngine.renderSongToWavDataUrl(song, 32000);
      const res = await fetch(`/api/voxel-themes/${encodeURIComponent(themeId)}/music/${slot}.ogg`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wavDataUrl: dataUrl }),
      });
      if (!res.ok) throw new Error(`Gagal simpan ${slot}.ogg (HTTP ${res.status})`);
      const savedInfo = (await res.json().catch(() => null)) as { bytes?: number } | null;
      this.wavBufferCache.delete(`${themeId}:${slot}`);
      saved.push(`${slot}.ogg`);
      totalBytes += typeof savedInfo?.bytes === 'number' && savedInfo.bytes > 0 ? savedInfo.bytes : bytes;
    }
    return { saved, totalBytes };
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuf && this.noiseBuf.sampleRate === ctx.sampleRate) {
      return this.noiseBuf;
    }
    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuf = buf;
    return buf;
  }

  /** Return a live MediaStream carrying SFX routed through the master compressor for MediaRecorder. */
  public getRecordAudioStream(): MediaStream | null {
    this.ensureContext(true);
    return this.recordDest?.stream ?? null;
  }

  /** Cinematic sub-bass punch (120Hz -> 34Hz) for heavy artillery hits, collapses & hero charges. */
  public playSubBassPunch(intensity = 1.0, pan = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const peak = Math.max(0.08, Math.min(0.45, 0.28 * intensity));
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(122, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.38);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    osc.connect(env);
    this.connectWithPan(ctx, env, pan);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  /** Dramatic hero/start stinger (horn chord + sub-bass + war drum). */
  public playHeroStinger() {
    this.playSubBassPunch(0.95, 0);
    this.playDrum();
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [196, 293.66, 392]; // G3, D4, G4 power chord
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(920, now);
      filt.frequency.exponentialRampToValueAtTime(420, now + 0.9);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, now + i * 0.025);
      env.gain.linearRampToValueAtTime(0.085, now + i * 0.025 + 0.05);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      osc.frequency.setValueAtTime(freq, now + i * 0.025);
      osc.connect(filt);
      filt.connect(env);
      this.connectWithPan(ctx, env, (i - 1) * 0.25);
      osc.start(now + i * 0.025);
      osc.stop(now + 1.0);
    });
  }

  private connectWithPan(ctx: AudioContext, node: AudioNode, pan: number) {
    const dest: AudioNode = this.sfxGain ?? ctx.destination;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      node.connect(panner);
      panner.connect(dest);
      if (this.sfxReverbSend) panner.connect(this.sfxReverbSend);
    } else {
      node.connect(dest);
      if (this.sfxReverbSend) node.connect(this.sfxReverbSend);
    }
  }

  public playDrum() {
    if (this.playThemeSfxPatch('drum', 1.0, 0)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Deep war-drum membrane
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(132, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);

    // Crisp skin attack transient
    const slap = ctx.createBufferSource();
    slap.buffer = this.getNoiseBuffer(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(620, now);
    lp.Q.value = 1.6;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.11, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    slap.connect(lp);
    lp.connect(sg);
    sg.connect(ctx.destination);
    slap.start(now, 0, 0.06);
  }

  public playHorn() {
    if (this.playThemeSfxPatch('horn', 1.0, 0)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Rich 3-voice brass ensemble with warm lowpass filter
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.linearRampToValueAtTime(1750, now + 0.14);
    filter.frequency.linearRampToValueAtTime(1200, now + 0.65);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.005, now);
    master.gain.linearRampToValueAtTime(0.14, now + 0.09);
    master.gain.setValueAtTime(0.12, now + 0.42);
    master.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    filter.connect(master);
    master.connect(ctx.destination);

    const detunes = [0.994, 1.0, 1.006];
    for (let i = 0; i < detunes.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 1 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(146.8 * detunes[i], now);
      osc.frequency.linearRampToValueAtTime(220 * detunes[i], now + 0.16);
      osc.frequency.linearRampToValueAtTime(196 * detunes[i], now + 0.62);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 0.74);
    }
  }

  public playSiegeImpact(energyScale = 1) {
    if (!this.admitVoice()) return;
    const sMs = performance.now();
    if (sMs - this.lastSiegeHitMs < 110) return;
    this.lastSiegeHitMs = sMs;
    const e = Math.max(0.45, Math.min(2.4, Number.isFinite(energyScale) ? energyScale : 1));
    if (this.playThemeSfxPatch('heavyArtillery', Math.min(1.25, 0.75 + 0.25 * e), (1 - e) * 0.12)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.sfxGain ?? ctx.destination;

    // Deep cinematic sub-bass cannon/boulder thump — heavier projectiles rumble deeper & longer
    const subDur = 0.34 + 0.36 * e;
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(Math.max(58, 108 - 18 * e), now);
    sub.frequency.exponentialRampToValueAtTime(Math.max(18, 28 - 4 * e), now + subDur);
    sg.gain.setValueAtTime(Math.min(0.55, 0.26 + 0.14 * e), now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + subDur + 0.04);
    sub.connect(sg);
    sg.connect(out);
    if (this.sfxReverbSend) sg.connect(this.sfxReverbSend);
    sub.start(now);
    sub.stop(now + subDur + 0.06);

    // Heavy stone/earth debris roar routed through compressor & battlefield reverb
    const roarDur = 0.28 + 0.42 * e;
    const crunch = ctx.createBufferSource();
    crunch.buffer = this.getNoiseBuffer(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.4;
    lp.frequency.setValueAtTime(Math.max(900, 2200 - 320 * e), now);
    lp.frequency.exponentialRampToValueAtTime(Math.max(120, 210 - 30 * e), now + roarDur);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(Math.min(0.42, 0.18 + 0.10 * e), now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + roarDur + 0.04);
    crunch.connect(lp);
    lp.connect(cg);
    cg.connect(out);
    if (this.sfxReverbSend) cg.connect(this.sfxReverbSend);
    crunch.start(now, Math.random() * 0.2, Math.min(0.49, roarDur + 0.06));
  }

  public playDirectArtillery() {
    if (this.playThemeSfxPatch('directArtillery', 1.0, (Math.random() - 0.5) * 0.8)) return;
    this.playVolley();
  }

  public playVolley() {
    if (!this.admitVoice()) return;
    const vMs = performance.now();
    if (vMs - this.lastVolleyMs < 75) return;
    this.lastVolleyMs = vMs;
    if (this.playThemeSfxPatch('ranged', 0.9, (Math.random() - 0.5) * 1.1)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.1;

    // 1. Crisp bowstring twang transient
    const twang = ctx.createOscillator();
    twang.type = 'triangle';
    const tf = 190 + Math.random() * 65;
    twang.frequency.setValueAtTime(tf, now);
    twang.frequency.exponentialRampToValueAtTime(tf * 0.48, now + 0.065);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.001, now);
    tg.gain.linearRampToValueAtTime(0.11, now + 0.003);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    twang.connect(tg);
    this.connectWithPan(ctx, tg, pan);
    twang.start(now);
    twang.stop(now + 0.085);

    // 2. Dual sweeping stereo air-whistle whoosh (tighter CPU than 3 voices, richer pitch arc)
    for (let i = 0; i < 2; i++) {
      const start = now + i * 0.022;
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400 + i * 520 + Math.random() * 300, start);
      bp.frequency.exponentialRampToValueAtTime(680, start + 0.16);
      bp.Q.value = 4.2;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.085, start + 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.17);
      src.connect(bp);
      bp.connect(g);
      this.connectWithPan(ctx, g, (Math.random() - 0.5) * 1.25);
      src.start(start, Math.random() * 0.3, 0.19);
    }
  }

  public playLaserRifle(intensity = 1.0) {
    if (!this.admitVoice()) return;
    const ms = performance.now();
    if (ms - this.lastLaserMs < 48 + Math.random() * 28) return;
    this.lastLaserMs = ms;
    if (this.playThemeSfxPatch('ranged', intensity, (Math.random() - 0.5) * 1.2)) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const vol = Math.min(1.2, Math.max(0.4, intensity));
    const pan = (Math.random() - 0.5) * 1.3;

    // 1. Classic crisp sci-fi laser sweep ("PEW-ZAP!")
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const startFreq = 1950 + Math.random() * 450;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(210 + Math.random() * 60, now + 0.11);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.11);
    bp.Q.value = 2.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075 * vol, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.125);

    osc.connect(bp);
    bp.connect(gain);
    this.connectWithPan(ctx, gain, pan);
    osc.start(now);
    osc.stop(now + 0.13);

    // 2. High-energy harmonic pulse transient
    const pulse = ctx.createOscillator();
    pulse.type = 'square';
    pulse.frequency.setValueAtTime(startFreq * 1.5, now);
    pulse.frequency.exponentialRampToValueAtTime(340, now + 0.06);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.032 * vol, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    pulse.connect(pg);
    this.connectWithPan(ctx, pg, pan);
    pulse.start(now);
    pulse.stop(now + 0.07);
  }

  public playLaserImpact(intensity = 1.0) {
    if (!this.admitVoice()) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const ms = performance.now();
    if (ms - this.lastLaserHitMs < 65) return;
    this.lastLaserHitMs = ms;

    const now = ctx.currentTime;
    const vol = Math.min(1.1, Math.max(0.35, intensity));
    const pan = (Math.random() - 0.5) * 1.2;

    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(3200, now);
    hp.frequency.exponentialRampToValueAtTime(950, now + 0.07);
    hp.Q.value = 3.0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.055 * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    src.connect(hp);
    hp.connect(g);
    this.connectWithPan(ctx, g, pan);
    src.start(now, Math.random() * 0.3, 0.08);
  }

  public playPlasmaBlast() {
    if (!this.admitVoice()) return;
    const pMs = performance.now();
    if (pMs - this.lastPlasmaMs < 70) return;
    this.lastPlasmaMs = pMs;
    if (this.playThemeSfxPatch('heavyArtillery', 1.0, 0)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.32);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2200, now);
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.32);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(lp);
    lp.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playSwordClash(intensity = 1.0) {
    if (!this.admitVoice()) return;
    const ms = performance.now();
    const minGap = 75 + Math.random() * 35;
    if (ms - this.lastClashMs < minGap) return;
    this.lastClashMs = ms;
    if (this.playThemeSfxPatch('melee', intensity, (Math.random() - 0.5) * 1.3)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const vol = Math.min(1.25, Math.max(0.35, intensity));
    const pan = (Math.random() - 0.5) * 1.3;

    // 1. Crisp metallic steel-on-steel scrape burst (bandpass noise)
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2600 + Math.random() * 2400, now);
    bp.Q.setValueAtTime(3.2 + Math.random() * 2.5, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.075 * vol, now + 0.004);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055 + Math.random() * 0.045);

    noise.connect(bp);
    bp.connect(nGain);
    this.connectWithPan(ctx, nGain, pan);
    noise.start(now, Math.random() * 0.4, 0.12);

    // 2. Triple inharmonic ringing steel partials (visceral blade clang)
    const baseFreq = 1480 + Math.random() * 1550;
    const ratios = [1.0, 1.54 + Math.random() * 0.22, 2.35 + Math.random() * 0.3];
    for (let i = 0; i < ratios.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseFreq * ratios[i], now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * ratios[i] * 0.92, now + 0.14);

      const oGain = ctx.createGain();
      const peak = (i === 0 ? 0.056 : i === 1 ? 0.034 : 0.018) * vol;
      oGain.gain.setValueAtTime(0.001, now);
      oGain.gain.linearRampToValueAtTime(peak, now + 0.002);
      oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095 + Math.random() * 0.085);

      osc.connect(oGain);
      this.connectWithPan(ctx, oGain, pan);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    // 3. Occasional dull wooden shield knock
    if (Math.random() < 0.35) {
      const thud = ctx.createOscillator();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(165 + Math.random() * 55, now);
      thud.frequency.exponentialRampToValueAtTime(68, now + 0.06);
      const tGain = ctx.createGain();
      tGain.gain.setValueAtTime(0.055 * vol, now);
      tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      thud.connect(tGain);
      this.connectWithPan(ctx, tGain, pan);
      thud.start(now);
      thud.stop(now + 0.07);
    }
  }

  public playBattleShout(kind: 'clash' | 'charge' | 'victory' = 'clash', intensity = 1.0) {
    if (!this.admitVoice()) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const ms = performance.now();
    if (kind === 'clash') {
      if (ms - this.lastShoutMs < 460 + Math.random() * 420) return;
      this.lastShoutMs = ms;
    } else if (kind === 'charge') {
      if (ms - this.lastChargeMs < 750) return;
      this.lastChargeMs = ms;
    } else {
      if (ms - this.lastChargeMs < 950) return;
      this.lastChargeMs = ms;
    }

    const now = ctx.currentTime;
    const vol = Math.min(1.25, Math.max(0.4, intensity));
    const voiceCount = kind === 'victory' ? 6 : kind === 'charge' ? 5 : 3;
    const noiseBuffer = this.getNoiseBuffer(ctx);

    for (let v = 0; v < voiceCount; v++) {
      const delay = v * (kind === 'clash' ? 0.045 : 0.055) + Math.random() * 0.04;
      const start = now + delay;
      const dur =
        kind === 'victory'
          ? 0.55 + Math.random() * 0.45
          : kind === 'charge'
            ? 0.38 + Math.random() * 0.28
            : 0.22 + Math.random() * 0.18;
      const pan = (Math.random() - 0.5) * 1.4;

      // Vocal formant filter ("AAH / HOO!" war-cry resonance)
      const formant = ctx.createBiquadFilter();
      formant.type = 'bandpass';
      const fStart =
        kind === 'victory'
          ? 760 + Math.random() * 320
          : kind === 'charge'
            ? 680 + Math.random() * 280
            : 580 + Math.random() * 340;
      formant.frequency.setValueAtTime(fStart, start);
      formant.frequency.linearRampToValueAtTime(
        fStart * (kind === 'victory' ? 1.18 : 0.86),
        start + dur,
      );
      formant.Q.setValueAtTime(3.0 + Math.random() * 1.8, start);

      const vGain = ctx.createGain();
      const peak = (kind === 'clash' ? 0.045 : 0.062) * vol;
      vGain.gain.setValueAtTime(0.001, start);
      vGain.gain.linearRampToValueAtTime(peak, start + dur * 0.22);
      vGain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      // Chest vocal cord sawtooth + breathy shout noise mixed into formant filter
      const cord = ctx.createOscillator();
      cord.type = 'sawtooth';
      const pitch = 115 + Math.random() * 82;
      cord.frequency.setValueAtTime(pitch, start);
      cord.frequency.exponentialRampToValueAtTime(
        pitch * (kind === 'victory' ? 1.15 : 0.82),
        start + dur,
      );
      const cordMix = ctx.createGain();
      cordMix.gain.value = 0.48;

      const breath = ctx.createBufferSource();
      breath.buffer = noiseBuffer;
      const breathMix = ctx.createGain();
      breathMix.gain.value = 0.72;

      cord.connect(cordMix);
      cordMix.connect(formant);
      breath.connect(breathMix);
      breathMix.connect(formant);

      formant.connect(vGain);
      this.connectWithPan(ctx, vGain, pan);

      cord.start(start);
      cord.stop(start + dur + 0.03);
      breath.start(start, Math.random() * 0.4, dur + 0.03);
    }
  }

  public playHitGrunt(intensity = 1.0) {
    if (!this.admitVoice()) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const ms = performance.now();
    if (ms - this.lastGruntMs < 135 + Math.random() * 90) return;
    this.lastGruntMs = ms;

    const now = ctx.currentTime;
    const vol = Math.min(1.2, Math.max(0.35, intensity));
    const pan = (Math.random() - 0.5) * 1.3;
    const dur = 0.11 + Math.random() * 0.07;

    // Flesh/armor impact thud
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(145 + Math.random() * 40, now);
    thud.frequency.exponentialRampToValueAtTime(52, now + 0.06);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.065 * vol, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    thud.connect(tg);
    this.connectWithPan(ctx, tg, pan);
    thud.start(now);
    thud.stop(now + 0.07);

    // Short pain grunt ("UGH!")
    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(520 + Math.random() * 220, now);
    formant.frequency.exponentialRampToValueAtTime(280, now + dur);
    formant.Q.value = 3.2;

    const cord = ctx.createOscillator();
    cord.type = 'sawtooth';
    const pitch = 135 + Math.random() * 55;
    cord.frequency.setValueAtTime(pitch, now);
    cord.frequency.exponentialRampToValueAtTime(pitch * 0.68, now + dur);

    const vg = ctx.createGain();
    vg.gain.setValueAtTime(0.001, now);
    vg.gain.linearRampToValueAtTime(0.048 * vol, now + 0.015);
    vg.gain.exponentialRampToValueAtTime(0.001, now + dur);

    cord.connect(formant);
    formant.connect(vg);
    this.connectWithPan(ctx, vg, pan);
    cord.start(now);
    cord.stop(now + dur + 0.01);
  }

  public playDeathCry(intensity = 1.0) {
    if (!this.admitVoice()) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const ms = performance.now();
    if (ms - this.lastDeathMs < 185 + Math.random() * 140) return;
    this.lastDeathMs = ms;

    const now = ctx.currentTime;
    const vol = Math.min(1.25, Math.max(0.4, intensity));
    const pan = (Math.random() - 0.5) * 1.4;
    const dur = 0.28 + Math.random() * 0.22;

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    const fStart = 720 + Math.random() * 260;
    formant.frequency.setValueAtTime(fStart, now);
    formant.frequency.exponentialRampToValueAtTime(290, now + dur);
    formant.Q.value = 2.8;

    const cord = ctx.createOscillator();
    cord.type = 'sawtooth';
    const pitch = 165 + Math.random() * 75;
    cord.frequency.setValueAtTime(pitch, now);
    cord.frequency.exponentialRampToValueAtTime(72 + Math.random() * 18, now + dur);

    const breath = ctx.createBufferSource();
    breath.buffer = this.getNoiseBuffer(ctx);
    const bMix = ctx.createGain();
    bMix.gain.value = 0.55;

    const cMix = ctx.createGain();
    cMix.gain.value = 0.65;

    const vg = ctx.createGain();
    vg.gain.setValueAtTime(0.001, now);
    vg.gain.linearRampToValueAtTime(0.062 * vol, now + 0.03);
    vg.gain.exponentialRampToValueAtTime(0.001, now + dur);

    cord.connect(cMix);
    cMix.connect(formant);
    breath.connect(bMix);
    bMix.connect(formant);
    formant.connect(vg);
    this.connectWithPan(ctx, vg, pan);

    cord.start(now);
    cord.stop(now + dur + 0.01);
    breath.start(now, Math.random() * 0.2, dur + 0.02);
  }

  public playSiegeCollapse() {
    if (!this.admitVoice()) return;
    const ms = performance.now();
    if (ms - this.lastSiegeDestroyMs < 240) return;
    this.lastSiegeDestroyMs = ms;
    if (this.playThemeSfxPatch('collapse', 1.0, 0)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const out = this.sfxGain ?? ctx.destination;

    // 1. Deep structural sub drop routed through compressor & battlefield reverb
    const boom = ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(86, now);
    boom.frequency.exponentialRampToValueAtTime(22, now + 0.55);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.36, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    boom.connect(bg);
    bg.connect(out);
    if (this.sfxReverbSend) bg.connect(this.sfxReverbSend);
    boom.start(now);
    boom.stop(now + 0.6);

    // 2. Dual staggered stone/timber debris crunches
    for (let i = 0; i < 2; i++) {
      const start = now + i * 0.09;
      const crack = ctx.createBufferSource();
      crack.buffer = this.getNoiseBuffer(ctx);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 1.6;
      lp.frequency.setValueAtTime(1900 - i * 500, start);
      lp.frequency.exponentialRampToValueAtTime(240, start + 0.38);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.24 - i * 0.06, start);
      cg.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
      crack.connect(lp);
      lp.connect(cg);
      cg.connect(out);
      if (this.sfxReverbSend) cg.connect(this.sfxReverbSend);
      crack.start(start, Math.random() * 0.2, 0.42);
    }
  }

  public playClick() {
    if (this.playThemeSfxPatch('click', 1.0, 0)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.035);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }
}

export const soundFX = new SoundEngine();
