// Synthesized Web Audio FX for drums, horns, arrow volleys, siege impacts, sword clashes & battle shouts

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private lastClashMs = 0;
  private lastShoutMs = 0;
  private lastChargeMs = 0;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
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

  private connectWithPan(ctx: AudioContext, node: AudioNode, pan: number) {
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      node.connect(panner);
      panner.connect(ctx.destination);
    } else {
      node.connect(ctx.destination);
    }
  }

  public playDrum() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.25);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playHorn() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.linearRampToValueAtTime(220, now + 0.18);
    osc.frequency.linearRampToValueAtTime(196, now + 0.55);
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  public playSiegeImpact() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(90, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.35);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  public playVolley() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.09);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playSwordClash(intensity = 1.0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const ms = performance.now();
    const minGap = 65 + Math.random() * 45;
    if (ms - this.lastClashMs < minGap) return;
    this.lastClashMs = ms;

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

    // 2. Dual inharmonic ringing steel partials (blade clang)
    const baseFreq = 1350 + Math.random() * 1450;
    const ratios = [1.0, 1.63 + Math.random() * 0.25];
    for (let i = 0; i < ratios.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseFreq * ratios[i], now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * ratios[i] * 0.94, now + 0.12);

      const oGain = ctx.createGain();
      const peak = (i === 0 ? 0.048 : 0.028) * vol;
      oGain.gain.setValueAtTime(0.001, now);
      oGain.gain.linearRampToValueAtTime(peak, now + 0.003);
      oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085 + Math.random() * 0.075);

      osc.connect(oGain);
      this.connectWithPan(ctx, oGain, pan);
      osc.start(now);
      osc.stop(now + 0.17);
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

  public playClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.05);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }
}

export const soundFX = new SoundEngine();
