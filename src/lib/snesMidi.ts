// Authentic SNES (SPC700-style) 8-Channel MIDI Sequencer & Synthesizer
// Uses Web Audio API with MIDI note events, 16-bit patches, and SPC700-style filtered echo delay.

export type SnesTrackId =
  | 'menu_three_kingdoms'
  | 'menu_mars'
  | 'battle_three_kingdoms'
  | 'battle_mars'
  | 'victory'
  | 'defeat';

export type SnesInstrument =
  | 'brass'
  | 'strings'
  | 'lead'
  | 'arp'
  | 'pad'
  | 'bass'
  | 'kick'
  | 'snare'
  | 'hat';

// [step16th, midiNote (0..127, or 36/38/42 for drums), dur16th, velocity (0..127)]
export type MidiStepNote = [number, number, number, number];

export interface SnesChannelTrack {
  instrument: SnesInstrument;
  pan: number; // -1..1
  gain: number;
  notes: MidiStepNote[];
}

export interface SnesMidiSong {
  id: SnesTrackId;
  bpm: number;
  totalSteps: number; // in 16th notes
  loop: boolean;
  echoWet: number;
  channels: SnesChannelTrack[];
}

function midiToFreq(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12);
}

// Helper to build repeating pattern bars cleanly
function repeatBar(
  pattern: MidiStepNote[],
  barSteps: number,
  bars: number,
  transposeSemitones?: number[],
): MidiStepNote[] {
  const out: MidiStepNote[] = [];
  for (let b = 0; b < bars; b++) {
    const tr = transposeSemitones ? (transposeSemitones[b % transposeSemitones.length] ?? 0) : 0;
    for (const [s, n, d, v] of pattern) {
      out.push([s + b * barSteps, n + tr, d, v]);
    }
  }
  return out;
}

// ---- MIDI Note Data for Each Theme ----

const MENU_3K_SONG: SnesMidiSong = {
  id: 'menu_three_kingdoms',
  bpm: 96,
  totalSteps: 64,
  loop: true,
  echoWet: 0.34,
  channels: [
    {
      instrument: 'lead',
      pan: 0.15,
      gain: 0.22,
      notes: [
        // D Pentatonic noble melody
        [0, 62, 6, 95], [6, 64, 2, 85], [8, 69, 6, 100], [14, 67, 2, 85],
        [16, 64, 4, 90], [20, 62, 4, 85], [24, 57, 8, 92],
        [32, 62, 4, 95], [36, 67, 4, 95], [40, 69, 6, 105], [46, 72, 2, 95],
        [48, 74, 8, 105], [56, 69, 8, 90],
      ],
    },
    {
      instrument: 'strings',
      pan: -0.25,
      gain: 0.18,
      notes: [
        [0, 50, 16, 72], [0, 57, 16, 68],
        [16, 48, 16, 72], [16, 55, 16, 68],
        [32, 46, 16, 74], [32, 53, 16, 70],
        [48, 45, 16, 76], [48, 52, 16, 70],
      ],
    },
    {
      instrument: 'arp',
      pan: 0.35,
      gain: 0.13,
      notes: repeatBar(
        [
          [0, 50, 2, 70], [4, 57, 2, 65], [8, 62, 2, 72], [12, 57, 2, 65],
        ],
        16,
        4,
        [0, -2, -4, -5],
      ),
    },
    {
      instrument: 'bass',
      pan: 0,
      gain: 0.24,
      notes: [
        [0, 38, 12, 95], [12, 38, 4, 80],
        [16, 36, 12, 95], [28, 36, 4, 80],
        [32, 34, 12, 95], [44, 34, 4, 80],
        [48, 33, 12, 95], [60, 33, 4, 85],
      ],
    },
  ],
};

const MENU_MARS_SONG: SnesMidiSong = {
  id: 'menu_mars',
  bpm: 100,
  totalSteps: 64,
  loop: true,
  echoWet: 0.42,
  channels: [
    {
      instrument: 'pad',
      pan: -0.2,
      gain: 0.22,
      notes: [
        [0, 52, 16, 78], [0, 59, 16, 70],
        [16, 53, 16, 78], [16, 60, 16, 70],
        [32, 55, 16, 80], [32, 62, 16, 72],
        [48, 52, 16, 76], [48, 59, 16, 72],
      ],
    },
    {
      instrument: 'arp',
      pan: 0.3,
      gain: 0.16,
      notes: repeatBar(
        [
          [0, 64, 2, 82], [2, 67, 2, 74], [4, 71, 2, 84], [6, 67, 2, 72],
          [8, 64, 2, 82], [10, 72, 2, 76], [12, 71, 2, 84], [14, 67, 2, 70],
        ],
        16,
        4,
        [0, 1, 3, 0],
      ),
    },
    {
      instrument: 'lead',
      pan: -0.1,
      gain: 0.18,
      notes: [
        [8, 76, 6, 90], [14, 77, 2, 82], [16, 76, 8, 92], [24, 72, 8, 84],
        [40, 79, 6, 95], [46, 77, 2, 86], [48, 76, 12, 96],
      ],
    },
    {
      instrument: 'bass',
      pan: 0,
      gain: 0.24,
      notes: repeatBar(
        [[0, 40, 6, 95], [8, 40, 6, 85], [14, 43, 2, 80]],
        16,
        4,
        [0, 1, 3, 0],
      ),
    },
  ],
};

const BATTLE_3K_SONG: SnesMidiSong = {
  id: 'battle_three_kingdoms',
  bpm: 128,
  totalSteps: 128,
  loop: true,
  echoWet: 0.26,
  channels: [
    {
      instrument: 'brass',
      pan: 0.12,
      gain: 0.24,
      notes: [
        // Bar 1-2 (Dm)
        [0, 62, 4, 110], [4, 62, 2, 95], [6, 65, 2, 100], [8, 69, 6, 115], [14, 67, 2, 95],
        [16, 65, 4, 105], [20, 64, 4, 100], [24, 62, 6, 110], [30, 60, 2, 95],
        // Bar 3-4 (C -> A)
        [32, 64, 4, 108], [36, 67, 4, 105], [40, 72, 6, 115], [46, 71, 2, 100],
        [48, 69, 8, 118], [56, 67, 4, 100], [60, 64, 4, 98],
        // Bar 5-6 (Bb -> C)
        [64, 70, 4, 112], [68, 69, 2, 100], [70, 67, 2, 98], [72, 65, 6, 110], [78, 67, 2, 100],
        [80, 69, 4, 112], [84, 72, 4, 115], [88, 74, 8, 120],
        // Bar 7-8 (Dm climax)
        [96, 76, 4, 116], [100, 74, 4, 112], [104, 72, 4, 108], [108, 69, 4, 104],
        [112, 74, 8, 122], [120, 69, 4, 105], [124, 67, 4, 96],
      ],
    },
    {
      instrument: 'strings',
      pan: -0.32,
      gain: 0.16,
      notes: [
        [0, 50, 16, 78], [16, 50, 16, 76],
        [32, 48, 16, 78], [48, 45, 16, 80],
        [64, 46, 16, 82], [80, 48, 16, 84],
        [96, 50, 16, 86], [112, 45, 16, 84],
      ],
    },
    {
      instrument: 'arp',
      pan: 0.34,
      gain: 0.12,
      notes: repeatBar(
        [
          [0, 50, 2, 74], [2, 57, 2, 68], [4, 62, 2, 78], [6, 57, 2, 68],
          [8, 50, 2, 74], [10, 57, 2, 68], [12, 62, 2, 78], [14, 57, 2, 68],
        ],
        16,
        8,
        [0, 0, -2, -5, -4, -2, 0, -5],
      ),
    },
    {
      instrument: 'bass',
      pan: 0,
      gain: 0.28,
      notes: repeatBar(
        [
          [0, 38, 3, 108], [4, 38, 2, 92], [6, 38, 2, 95],
          [8, 38, 3, 108], [12, 45, 2, 100], [14, 41, 2, 95],
        ],
        16,
        8,
        [0, 0, -2, -5, -4, -2, 0, -5],
      ),
    },
    {
      instrument: 'kick',
      pan: 0,
      gain: 0.34,
      notes: repeatBar(
        [[0, 36, 2, 118], [6, 36, 2, 100], [8, 36, 2, 115], [14, 36, 2, 92]],
        16,
        8,
      ),
    },
    {
      instrument: 'snare',
      pan: -0.1,
      gain: 0.24,
      notes: repeatBar(
        [[4, 38, 2, 105], [12, 38, 2, 112], [15, 38, 1, 78]],
        16,
        8,
      ),
    },
    {
      instrument: 'hat',
      pan: 0.22,
      gain: 0.12,
      notes: repeatBar(
        [[0, 42, 1, 78], [2, 42, 1, 65], [4, 42, 1, 82], [6, 42, 1, 65], [8, 42, 1, 78], [10, 42, 1, 65], [12, 42, 1, 84], [14, 42, 1, 72]],
        16,
        8,
      ),
    },
  ],
};

const BATTLE_MARS_SONG: SnesMidiSong = {
  id: 'battle_mars',
  bpm: 136,
  totalSteps: 128,
  loop: true,
  echoWet: 0.30,
  channels: [
    {
      instrument: 'lead',
      pan: 0.1,
      gain: 0.24,
      notes: [
        // Energetic SNES sci-fi E-Phrygian / Minor lead (Mega Man X / F-Zero vibe)
        [0, 64, 3, 114], [4, 67, 2, 104], [6, 71, 2, 110], [8, 72, 4, 118], [12, 71, 2, 106], [14, 67, 2, 102],
        [16, 65, 4, 112], [20, 64, 4, 106], [24, 62, 4, 105], [28, 64, 4, 110],
        [32, 64, 3, 115], [36, 71, 2, 108], [38, 72, 2, 112], [40, 76, 4, 120], [44, 74, 2, 110], [46, 72, 2, 108],
        [48, 71, 6, 116], [54, 69, 2, 102], [56, 67, 8, 112],
        // B section: high tension
        [64, 77, 4, 118], [68, 76, 2, 108], [70, 74, 2, 106], [72, 72, 4, 115], [76, 74, 4, 112],
        [80, 76, 4, 118], [84, 79, 4, 122], [88, 76, 6, 116], [94, 74, 2, 104],
        [96, 72, 4, 114], [100, 71, 4, 110], [104, 69, 4, 108], [108, 67, 4, 106],
        [112, 65, 4, 112], [116, 67, 4, 114], [120, 71, 8, 120],
      ],
    },
    {
      instrument: 'pad',
      pan: -0.28,
      gain: 0.16,
      notes: [
        [0, 52, 16, 75], [16, 53, 16, 78],
        [32, 52, 16, 75], [48, 55, 16, 80],
        [64, 53, 16, 82], [80, 55, 16, 84],
        [96, 57, 16, 82], [112, 53, 16, 80],
      ],
    },
    {
      instrument: 'arp',
      pan: 0.35,
      gain: 0.14,
      notes: repeatBar(
        [
          [0, 64, 1, 84], [2, 71, 1, 78], [4, 76, 1, 86], [6, 71, 1, 78],
          [8, 64, 1, 84], [10, 71, 1, 78], [12, 76, 1, 86], [14, 79, 1, 88],
        ],
        16,
        8,
        [0, 1, 0, 3, 1, 3, 5, 1],
      ),
    },
    {
      instrument: 'bass',
      pan: 0,
      gain: 0.30,
      notes: repeatBar(
        [
          [0, 40, 2, 112], [2, 40, 2, 90], [4, 52, 2, 104], [6, 40, 2, 92],
          [8, 40, 2, 112], [10, 40, 2, 92], [12, 52, 2, 106], [14, 43, 2, 98],
        ],
        16,
        8,
        [0, 1, 0, 3, 1, 3, 5, 1],
      ),
    },
    {
      instrument: 'kick',
      pan: 0,
      gain: 0.36,
      notes: repeatBar(
        [[0, 36, 2, 120], [4, 36, 2, 102], [8, 36, 2, 118], [10, 36, 2, 96], [14, 36, 2, 104]],
        16,
        8,
      ),
    },
    {
      instrument: 'snare',
      pan: -0.08,
      gain: 0.25,
      notes: repeatBar(
        [[4, 38, 2, 112], [12, 38, 2, 116], [15, 38, 1, 84]],
        16,
        8,
      ),
    },
    {
      instrument: 'hat',
      pan: 0.25,
      gain: 0.13,
      notes: repeatBar(
        [
          [0, 42, 1, 82], [2, 42, 1, 68], [4, 42, 1, 86], [6, 42, 1, 70],
          [8, 42, 1, 82], [10, 42, 1, 68], [12, 42, 1, 88], [14, 42, 1, 76],
        ],
        16,
        8,
      ),
    },
  ],
};

const VICTORY_SONG: SnesMidiSong = {
  id: 'victory',
  bpm: 132,
  totalSteps: 36,
  loop: false,
  echoWet: 0.35,
  channels: [
    {
      instrument: 'brass',
      pan: 0,
      gain: 0.28,
      notes: [
        [0, 67, 2, 110], [2, 67, 2, 105], [4, 67, 2, 110], [6, 72, 6, 122],
        [12, 71, 2, 112], [14, 72, 2, 115], [16, 74, 4, 120], [20, 76, 12, 125],
      ],
    },
    {
      instrument: 'arp',
      pan: 0.25,
      gain: 0.16,
      notes: [
        [6, 60, 2, 85], [8, 64, 2, 88], [10, 67, 2, 90],
        [20, 64, 2, 92], [22, 67, 2, 95], [24, 72, 4, 100], [28, 76, 4, 102],
      ],
    },
    {
      instrument: 'bass',
      pan: 0,
      gain: 0.26,
      notes: [[0, 43, 6, 105], [6, 48, 6, 110], [16, 43, 4, 108], [20, 48, 12, 115]],
    },
    {
      instrument: 'snare',
      pan: 0,
      gain: 0.24,
      notes: [[0, 38, 1, 90], [2, 38, 1, 95], [4, 38, 1, 100], [6, 38, 2, 115], [18, 38, 1, 95], [20, 38, 2, 118]],
    },
  ],
};

const DEFEAT_SONG: SnesMidiSong = {
  id: 'defeat',
  bpm: 88,
  totalSteps: 36,
  loop: false,
  echoWet: 0.4,
  channels: [
    {
      instrument: 'strings',
      pan: 0,
      gain: 0.24,
      notes: [
        [0, 64, 6, 98], [6, 62, 6, 92], [12, 60, 6, 88], [18, 59, 6, 84], [24, 57, 10, 90],
      ],
    },
    {
      instrument: 'bass',
      pan: 0,
      gain: 0.22,
      notes: [[0, 40, 12, 90], [12, 38, 12, 88], [24, 33, 10, 92]],
    },
  ],
};

const SONGS: Record<SnesTrackId, SnesMidiSong> = {
  menu_three_kingdoms: MENU_3K_SONG,
  menu_mars: MENU_MARS_SONG,
  battle_three_kingdoms: BATTLE_3K_SONG,
  battle_mars: BATTLE_MARS_SONG,
  victory: VICTORY_SONG,
  defeat: DEFEAT_SONG,
};

export class SnesMidiEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private echoSend: GainNode | null = null;

  private timerId: number | null = null;
  private currentSong: SnesMidiSong | null = null;
  private currentTrackId: SnesTrackId | null = null;
  private nextStepTime = 0;
  private currentStep = 0;
  private playing = false;
  public muted = false;
  public volume = 0.42;

  public bindContext(ctx: AudioContext, noiseBuf: AudioBuffer) {
    if (this.ctx === ctx && this.masterGain) return;
    this.ctx = ctx;
    this.noiseBuf = noiseBuf;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;
    master.connect(ctx.destination);
    this.masterGain = master;

    // SPC700-style stereo echo / damped feedback delay
    const echoIn = ctx.createGain();
    echoIn.gain.value = 0.28;
    const delay = ctx.createDelay(0.6);
    delay.delayTime.value = 0.175;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2100;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;

    echoIn.connect(delay);
    delay.connect(damp);
    damp.connect(master);
    damp.connect(fb);
    fb.connect(delay);
    this.echoSend = echoIn;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public getCurrentTrack(): SnesTrackId | null {
    return this.currentTrackId;
  }

  public play(trackId: SnesTrackId) {
    if (!this.ctx) return;
    if (this.playing && this.currentTrackId === trackId && SONGS[trackId].loop) return;
    this.stop();
    const song = SONGS[trackId];
    this.currentSong = song;
    this.currentTrackId = trackId;
    this.currentStep = 0;
    this.nextStepTime = this.ctx.currentTime + 0.06;
    this.playing = true;
    if (this.echoSend) {
      this.echoSend.gain.setTargetAtTime(song.echoWet, this.ctx.currentTime, 0.05);
    }
    this.timerId = window.setInterval(() => this.scheduler(), 25);
  }

  public stop() {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.playing = false;
    this.currentSong = null;
    this.currentTrackId = null;
  }

  private scheduler() {
    if (!this.ctx || !this.playing || !this.currentSong) return;
    if (this.ctx.state === 'suspended') return;

    const song = this.currentSong;
    const stepDur = 60 / song.bpm / 4; // 16th note duration in seconds
    const lookahead = 0.14;

    while (this.nextStepTime < this.ctx.currentTime + lookahead) {
      this.scheduleStep(song, this.currentStep, this.nextStepTime, stepDur);
      this.nextStepTime += stepDur;
      this.currentStep += 1;
      if (this.currentStep >= song.totalSteps) {
        if (song.loop) {
          this.currentStep = 0;
        } else {
          this.stop();
          return;
        }
      }
    }
  }

  private scheduleStep(song: SnesMidiSong, step: number, time: number, stepDur: number) {
    for (let c = 0; c < song.channels.length; c++) {
      const ch = song.channels[c];
      for (let i = 0; i < ch.notes.length; i++) {
        const [nStep, midiNote, durSteps, vel] = ch.notes[i];
        if (nStep === step) {
          this.triggerVoice(
            ch.instrument,
            midiNote,
            time,
            Math.max(0.04, durSteps * stepDur * 0.94),
            (vel / 127) * ch.gain,
            ch.pan,
          );
        }
      }
    }
  }

  private routeOut(node: AudioNode, pan: number, sendEcho = true) {
    if (!this.ctx || !this.masterGain) return;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
      node.connect(p);
      p.connect(this.masterGain);
      if (sendEcho && this.echoSend) p.connect(this.echoSend);
    } else {
      node.connect(this.masterGain);
      if (sendEcho && this.echoSend) node.connect(this.echoSend);
    }
  }

  private triggerVoice(
    inst: SnesInstrument,
    midiNote: number,
    time: number,
    dur: number,
    gainAmt: number,
    pan: number,
  ) {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || this.muted) return;

    if (inst === 'kick') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(135, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);
      g.gain.setValueAtTime(gainAmt, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
      osc.connect(g);
      this.routeOut(g, pan, false);
      osc.start(time);
      osc.stop(time + 0.15);
      return;
    }

    if (inst === 'snare' && this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1950, time);
      bp.Q.value = 1.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(gainAmt, time);
      ng.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
      src.connect(bp);
      bp.connect(ng);
      this.routeOut(ng, pan, true);
      src.start(time, 0.05, 0.15);

      // Snare body tone
      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(190, time);
      body.frequency.exponentialRampToValueAtTime(95, time + 0.07);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(gainAmt * 0.5, time);
      bg.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
      body.connect(bg);
      this.routeOut(bg, pan, false);
      body.start(time);
      body.stop(time + 0.09);
      return;
    }

    if (inst === 'hat' && this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(6800, time);
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(gainAmt, time);
      hg.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
      src.connect(hp);
      hp.connect(hg);
      this.routeOut(hg, pan, false);
      src.start(time, 0.12, 0.06);
      return;
    }

    const freq = midiToFreq(midiNote);
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    if (inst === 'bass') {
      osc.type = 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, time);
      filter.frequency.exponentialRampToValueAtTime(360, time + Math.min(dur, 0.14));
      env.gain.setValueAtTime(0.001, time);
      env.gain.linearRampToValueAtTime(gainAmt, time + 0.008);
      env.gain.exponentialRampToValueAtTime(gainAmt * 0.55, time + dur * 0.65);
      env.gain.exponentialRampToValueAtTime(0.001, time + dur);
      osc.connect(filter);
      filter.connect(env);
      this.routeOut(env, pan, false);
      osc.start(time);
      osc.stop(time + dur + 0.02);
      return;
    }

    if (inst === 'arp') {
      osc.type = 'square';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3200, time);
      filter.frequency.exponentialRampToValueAtTime(1400, time + dur);
      env.gain.setValueAtTime(0.001, time);
      env.gain.linearRampToValueAtTime(gainAmt, time + 0.006);
      env.gain.exponentialRampToValueAtTime(0.001, time + dur);
      osc.connect(filter);
      filter.connect(env);
      this.routeOut(env, pan, true);
      osc.start(time);
      osc.stop(time + dur + 0.02);
      return;
    }

    if (inst === 'brass' || inst === 'lead') {
      osc.type = 'sawtooth';
      filter.type = 'lowpass';
      filter.Q.value = inst === 'brass' ? 2.2 : 1.5;
      filter.frequency.setValueAtTime(inst === 'brass' ? 950 : 2800, time);
      filter.frequency.linearRampToValueAtTime(inst === 'brass' ? 2900 : 2200, time + 0.06);

      // Subtle 16-bit vibrato on longer notes
      if (dur > 0.22) {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = 5.6;
        lfoGain.gain.value = freq * 0.008;
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        lfo.start(time + 0.08);
        lfo.stop(time + dur + 0.02);
      }

      env.gain.setValueAtTime(0.001, time);
      env.gain.linearRampToValueAtTime(gainAmt, time + (inst === 'brass' ? 0.032 : 0.015));
      env.gain.setValueAtTime(gainAmt * 0.85, time + dur * 0.82);
      env.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.03);

      osc.connect(filter);
      filter.connect(env);
      this.routeOut(env, pan, true);
      osc.start(time);
      osc.stop(time + dur + 0.04);
      return;
    }

    // strings & pad: dual detuned voices for lush SNES ensemble
    const osc2 = ctx.createOscillator();
    osc.type = inst === 'pad' ? 'triangle' : 'sawtooth';
    osc2.type = inst === 'pad' ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(freq * 0.996, time);
    osc2.frequency.setValueAtTime(freq * 1.004, time);
    filter.type = 'lowpass';
    filter.frequency.value = inst === 'pad' ? 1600 : 2200;

    const atk = inst === 'pad' ? 0.14 : 0.07;
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(gainAmt * 0.7, time + atk);
    env.gain.setValueAtTime(gainAmt * 0.6, time + dur * 0.8);
    env.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.08);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(env);
    this.routeOut(env, pan, true);
    osc.start(time);
    osc2.start(time);
    osc.stop(time + dur + 0.1);
    osc2.stop(time + dur + 0.1);
  }
}
