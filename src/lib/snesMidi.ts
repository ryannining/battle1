// Authentic SNES (SPC700-style) 8-Channel MIDI Sequencer & Synthesizer
// Uses Web Audio API with MIDI note events, 16-bit patches, and SPC700-style filtered echo delay.

export type SnesTrackId =
  | 'menu_three_kingdoms'
  | 'menu_mars'
  | 'menu_grand_kingdom'
  | 'battle_three_kingdoms'
  | 'battle_mars'
  | 'battle_grand_kingdom'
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
  | 'hat'
  | 'plucked'
  | 'flute'
  | 'taiko'
  | 'synth_lead';

// [step16th, midiNote (0..127, or 36/38/42 for drums), dur16th, velocity (0..127)]
export type MidiStepNote = [number, number, number, number];

export interface SnesChannelTrack {
  instrument: SnesInstrument;
  pan: number; // -1..1
  gain: number;
  notes: MidiStepNote[];
}

export interface SnesMidiSong {
  id: SnesTrackId | string;
  bpm: number;
  totalSteps: number; // in 16th notes
  loop: boolean;
  echoWet: number;
  channels: SnesChannelTrack[];
}

export type ThemeMusicSlot = 'menu' | 'battle' | 'victory' | 'defeat';
export type ThemeMusicSongInput = Partial<SnesMidiSong> & { channels: SnesChannelTrack[] };
export type ThemeMusicPack = Partial<Record<ThemeMusicSlot, ThemeMusicSongInput>>;

const VALID_INSTRUMENTS = new Set<string>([
  'brass', 'strings', 'lead', 'arp', 'pad', 'bass', 'kick', 'snare', 'hat',
  'plucked', 'flute', 'taiko', 'synth_lead',
]);

export function normalizeCustomMidiSong(
  raw: ThemeMusicSongInput | undefined | null,
  fallbackId: string,
  defaultLoop = true,
): SnesMidiSong | null {
  if (!raw || !Array.isArray(raw.channels) || raw.channels.length === 0) return null;
  const bpm = typeof raw.bpm === 'number' && Number.isFinite(raw.bpm) ? Math.max(40, Math.min(240, raw.bpm)) : 120;
  const totalSteps =
    typeof raw.totalSteps === 'number' && Number.isFinite(raw.totalSteps)
      ? Math.max(16, Math.min(1024, Math.round(raw.totalSteps)))
      : 64;
  const channels: SnesChannelTrack[] = [];
  for (const ch of raw.channels) {
    if (!ch || !Array.isArray(ch.notes) || ch.notes.length === 0) continue;
    const inst = VALID_INSTRUMENTS.has(String(ch.instrument)) ? (ch.instrument as SnesInstrument) : 'lead';
    const pan = typeof ch.pan === 'number' && Number.isFinite(ch.pan) ? Math.max(-1, Math.min(1, ch.pan)) : 0;
    const gain = typeof ch.gain === 'number' && Number.isFinite(ch.gain) ? Math.max(0.02, Math.min(0.6, ch.gain)) : 0.2;
    const notes: MidiStepNote[] = [];
    for (const n of ch.notes) {
      if (!Array.isArray(n) || n.length < 3) continue;
      const step = Math.max(0, Math.min(totalSteps - 1, Math.round(Number(n[0]) || 0)));
      const midi = Math.max(12, Math.min(120, Math.round(Number(n[1]) || 60)));
      const dur = Math.max(1, Math.min(64, Math.round(Number(n[2]) || 2)));
      const vel = Math.max(10, Math.min(127, Math.round(n[3] !== undefined ? Number(n[3]) : 95)));
      notes.push([step, midi, dur, vel]);
    }
    if (notes.length > 0) channels.push({ instrument: inst, pan, gain, notes });
  }
  if (channels.length === 0) return null;
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : fallbackId,
    bpm,
    totalSteps,
    loop: typeof raw.loop === 'boolean' ? raw.loop : defaultLoop,
    echoWet: typeof raw.echoWet === 'number' && Number.isFinite(raw.echoWet) ? Math.max(0, Math.min(0.8, raw.echoWet)) : 0.3,
    channels,
  };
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

const MENU_GRAND_KINGDOM_SONG: SnesMidiSong = {
  id: 'menu_grand_kingdom',
  bpm: 96,
  totalSteps: 64,
  loop: true,
  echoWet: 0.28,
  channels: [
    {
      instrument: 'brass',
      pan: -0.15,
      gain: 0.24,
      notes: [
        [0, 62, 6, 102], [6, 65, 2, 94], [8, 69, 8, 108],
        [16, 67, 4, 98], [20, 65, 4, 94], [24, 62, 8, 100],
        [32, 69, 6, 106], [38, 72, 2, 100], [40, 74, 8, 112],
        [48, 72, 4, 100], [52, 69, 4, 96], [56, 65, 4, 94], [60, 62, 4, 98],
      ],
    },
    {
      instrument: 'arp',
      pan: 0.3,
      gain: 0.16,
      notes: [
        [0, 62, 2, 74], [2, 69, 2, 78], [4, 74, 2, 84], [6, 69, 2, 76],
        [8, 62, 2, 74], [10, 69, 2, 78], [12, 74, 2, 84], [14, 77, 2, 82],
        [16, 60, 2, 72], [18, 67, 2, 76], [20, 72, 2, 82], [22, 67, 2, 76],
        [24, 62, 2, 74], [26, 65, 2, 76], [28, 69, 2, 80], [30, 74, 2, 84],
        [32, 65, 2, 76], [34, 69, 2, 80], [36, 74, 2, 86], [38, 77, 2, 84],
        [40, 67, 2, 78], [42, 72, 2, 82], [44, 74, 2, 86], [46, 79, 2, 84],
        [48, 64, 2, 76], [50, 69, 2, 80], [52, 72, 2, 82], [54, 69, 2, 78],
        [56, 62, 2, 74], [58, 65, 2, 76], [60, 69, 2, 80], [62, 74, 2, 84],
      ],
    },
    {
      instrument: 'strings',
      pan: 0.1,
      gain: 0.2,
      notes: [
        [0, 50, 16, 84], [16, 48, 16, 82], [32, 53, 16, 88], [48, 52, 8, 84], [56, 50, 8, 86],
      ],
    },
    {
      instrument: 'bass',
      pan: 0,
      gain: 0.26,
      notes: [
        [0, 38, 8, 102], [8, 38, 8, 96], [16, 36, 8, 98], [24, 38, 8, 100],
        [32, 41, 8, 102], [40, 43, 8, 100], [48, 40, 8, 98], [56, 38, 8, 104],
      ],
    },
    {
      instrument: 'kick',
      pan: 0,
      gain: 0.24,
      notes: [
        [0, 36, 2, 112], [12, 36, 2, 92], [16, 36, 2, 108], [28, 36, 2, 96],
        [32, 36, 2, 114], [44, 36, 2, 96], [48, 36, 2, 110], [60, 36, 2, 102],
      ],
    },
    {
      instrument: 'snare',
      pan: -0.1,
      gain: 0.12,
      notes: [
        [8, 38, 2, 78], [24, 38, 2, 82], [40, 38, 2, 84], [56, 38, 2, 88], [62, 38, 2, 94],
      ],
    },
  ],
};

const BATTLE_GRAND_KINGDOM_SONG: SnesMidiSong = {
  id: 'battle_grand_kingdom',
  bpm: 138,
  totalSteps: 64,
  loop: true,
  echoWet: 0.2,
  channels: [
    {
      instrument: 'brass',
      pan: -0.2,
      gain: 0.26,
      notes: [
        [0, 62, 4, 114], [4, 62, 2, 102], [6, 65, 2, 106], [8, 69, 4, 118], [12, 67, 4, 108],
        [16, 65, 4, 110], [20, 62, 4, 104], [24, 60, 4, 106], [28, 62, 4, 110],
        [32, 69, 4, 118], [36, 69, 2, 108], [38, 72, 2, 112], [40, 74, 6, 122], [46, 72, 2, 110],
        [48, 69, 4, 112], [52, 67, 4, 106], [56, 65, 4, 108], [60, 62, 4, 114],
      ],
    },
    {
      instrument: 'lead',
      pan: 0.18,
      gain: 0.19,
      notes: [
        [0, 74, 2, 96], [2, 77, 2, 100], [4, 81, 4, 108], [8, 79, 2, 98], [10, 77, 2, 96], [12, 74, 4, 102],
        [16, 72, 2, 96], [18, 74, 2, 100], [20, 77, 4, 106], [24, 74, 4, 98], [28, 69, 4, 96],
        [32, 74, 2, 100], [34, 79, 2, 104], [36, 81, 4, 112], [40, 86, 4, 118], [44, 84, 4, 110],
        [48, 81, 4, 108], [52, 79, 4, 104], [56, 77, 4, 106], [60, 74, 4, 112],
      ],
    },
    {
      instrument: 'arp',
      pan: 0.32,
      gain: 0.15,
      notes: [
        [0, 62, 2, 82], [2, 69, 2, 86], [4, 74, 2, 90], [6, 69, 2, 84],
        [8, 62, 2, 82], [10, 69, 2, 86], [12, 74, 2, 90], [14, 69, 2, 84],
        [16, 60, 2, 80], [18, 67, 2, 84], [20, 72, 2, 88], [22, 67, 2, 82],
        [24, 62, 2, 82], [26, 65, 2, 84], [28, 69, 2, 88], [30, 74, 2, 90],
        [32, 65, 2, 84], [34, 69, 2, 88], [36, 74, 2, 92], [38, 77, 2, 90],
        [40, 67, 2, 86], [42, 72, 2, 90], [44, 74, 2, 94], [46, 79, 2, 92],
        [48, 64, 2, 84], [50, 69, 2, 88], [52, 72, 2, 90], [54, 69, 2, 86],
        [56, 62, 2, 84], [58, 65, 2, 86], [60, 69, 2, 90], [62, 74, 2, 94],
      ],
    },
    {
      instrument: 'bass',
      pan: 0,
      gain: 0.30,
      notes: [
        [0, 38, 2, 112], [2, 38, 2, 96], [4, 38, 2, 108], [6, 38, 2, 96],
        [8, 38, 2, 112], [10, 38, 2, 96], [12, 41, 2, 106], [14, 43, 2, 108],
        [16, 36, 2, 110], [18, 36, 2, 94], [20, 36, 2, 106], [22, 36, 2, 94],
        [24, 38, 2, 110], [26, 38, 2, 96], [28, 40, 2, 104], [30, 41, 2, 108],
        [32, 41, 2, 112], [34, 41, 2, 96], [36, 41, 2, 108], [38, 41, 2, 96],
        [40, 43, 2, 114], [42, 43, 2, 98], [44, 43, 2, 110], [46, 45, 2, 112],
        [48, 40, 2, 110], [50, 40, 2, 96], [52, 38, 2, 108], [54, 36, 2, 104],
        [56, 38, 2, 112], [58, 38, 2, 98], [60, 45, 2, 110], [62, 38, 2, 114],
      ],
    },
    {
      instrument: 'kick',
      pan: 0,
      gain: 0.32,
      notes: [
        [0, 36, 2, 122], [4, 36, 2, 108], [8, 36, 2, 120], [12, 36, 2, 108], [14, 36, 2, 102],
        [16, 36, 2, 122], [20, 36, 2, 108], [24, 36, 2, 120], [28, 36, 2, 110],
        [32, 36, 2, 124], [36, 36, 2, 110], [40, 36, 2, 124], [44, 36, 2, 112], [46, 36, 2, 104],
        [48, 36, 2, 122], [52, 36, 2, 110], [56, 36, 2, 122], [60, 36, 2, 116], [62, 36, 2, 110],
      ],
    },
    {
      instrument: 'snare',
      pan: -0.1,
      gain: 0.18,
      notes: [
        [4, 38, 1, 96], [8, 38, 1, 92], [12, 38, 1, 104], [15, 38, 1, 88],
        [20, 38, 1, 96], [24, 38, 1, 92], [28, 38, 1, 108], [30, 38, 1, 96],
        [36, 38, 1, 100], [40, 38, 1, 96], [44, 38, 1, 108], [47, 38, 1, 92],
        [52, 38, 1, 100], [56, 38, 1, 98], [60, 38, 1, 112], [62, 38, 1, 104], [63, 38, 1, 108],
      ],
    },
    {
      instrument: 'hat',
      pan: 0.22,
      gain: 0.1,
      notes: Array.from({ length: 32 }, (_, i) => [i * 2, 42, 1, i % 2 === 0 ? 84 : 62] as [number, number, number, number]),
    },
  ],
};

const SONGS: Record<SnesTrackId, SnesMidiSong> = {
  menu_three_kingdoms: MENU_3K_SONG,
  menu_mars: MENU_MARS_SONG,
  menu_grand_kingdom: MENU_GRAND_KINGDOM_SONG,
  battle_three_kingdoms: BATTLE_3K_SONG,
  battle_mars: BATTLE_MARS_SONG,
  battle_grand_kingdom: BATTLE_GRAND_KINGDOM_SONG,
  victory: VICTORY_SONG,
  defeat: DEFEAT_SONG,
};

export class SnesMidiEngine {
  private ctx: BaseAudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private outputGain: GainNode | null = null;
  private echoSend: GainNode | null = null;

  private timerId: number | null = null;
  private currentSong: SnesMidiSong | null = null;
  private currentTrackId: string | null = null;
  private nextStepTime = 0;
  private currentStep = 0;
  private playing = false;
  public muted = false;
  public volume = 0.42;

  public bindContext(ctx: BaseAudioContext, noiseBuf: AudioBuffer, dest?: AudioNode) {
    if (this.ctx === ctx && this.masterGain) return;
    this.ctx = ctx;
    this.noiseBuf = noiseBuf;

    // Master glue compressor/limiter so orchestral brass & taiko stay huge without clipping
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 14;
    comp.ratio.value = 4.2;
    comp.attack.value = 0.008;
    comp.release.value = 0.18;

    const master = ctx.createGain();
    master.gain.value = 1.0;
    const output = ctx.createGain();
    output.gain.value = this.muted ? 0 : this.volume;
    master.connect(comp);
    comp.connect(output);
    output.connect(dest ?? ctx.destination);
    this.masterGain = master;
    this.outputGain = output;

    // Lightweight Stereo Hall Reflection Network (2 damped delay taps — zero ConvolverNode CPU spikes!)
    const hallL = ctx.createDelay(0.5);
    hallL.delayTime.value = 0.089;
    const hallR = ctx.createDelay(0.5);
    hallR.delayTime.value = 0.127;
    const hallLpL = ctx.createBiquadFilter();
    hallLpL.type = 'lowpass';
    hallLpL.frequency.value = 2600;
    const hallLpR = ctx.createBiquadFilter();
    hallLpR.type = 'lowpass';
    hallLpR.frequency.value = 2200;
    const fbL = ctx.createGain();
    fbL.gain.value = 0.34;
    const fbR = ctx.createGain();
    fbR.gain.value = 0.32;
    const hallMix = ctx.createGain();
    hallMix.gain.value = 0.42;

    // Warm stereo echo input feeding both hall taps (cross-coupled for wide stereo space)
    const echoIn = ctx.createGain();
    echoIn.gain.value = 0.28;
    echoIn.connect(hallL);
    echoIn.connect(hallR);
    hallL.connect(hallLpL);
    hallR.connect(hallLpR);
    hallLpL.connect(hallMix);
    hallLpR.connect(hallMix);
    hallLpL.connect(fbL);
    hallLpR.connect(fbR);
    fbL.connect(hallR);
    fbR.connect(hallL);
    hallMix.connect(master);
    this.echoSend = echoIn;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.outputGain && this.ctx) {
      this.outputGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.outputGain && this.ctx && !this.muted) {
      this.outputGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public getCurrentTrack(): string | null {
    return this.currentTrackId;
  }

  public play(trackId: SnesTrackId) {
    if (!this.ctx) return;
    if (this.playing && this.currentTrackId === trackId && SONGS[trackId].loop) return;
    this.playSongObject(SONGS[trackId], trackId);
  }

  public playCustomSong(song: SnesMidiSong, cacheKey?: string) {
    if (!this.ctx) return;
    const key = cacheKey ?? String(song.id);
    if (this.playing && this.currentTrackId === key && song.loop) return;
    this.playSongObject(song, key);
  }

  private playSongObject(song: SnesMidiSong, trackKey: string) {
    if (!this.ctx) return;
    this.stop();
    this.currentSong = song;
    this.currentTrackId = trackKey;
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

  /**
   * Render lagu MIDI secara offline ke OfflineAudioContext (dipakai export MP4 battlevid).
   * Menggunakan scheduleStep + triggerVoice + SPC700 stereo echo yang persis sama dengan game.
   */
  public renderTrackOffline(
    ctx: BaseAudioContext,
    noiseBuf: AudioBuffer,
    trackId: SnesTrackId,
    durationSec: number,
    opts: { startOffsetSec?: number; volume?: number; dest?: AudioNode; startAtSec?: number } = {},
  ) {
    const song = SONGS[trackId];
    if (!song || durationSec <= 0) return;
    this.volume = opts.volume ?? this.volume;
    this.muted = false;
    this.bindContext(ctx, noiseBuf, opts.dest);
    if (this.echoSend) {
      this.echoSend.gain.setValueAtTime(song.echoWet, opts.startAtSec ?? 0);
    }

    const stepDur = 60 / song.bpm / 4;
    const startAt = Math.max(0, opts.startAtSec ?? 0);
    const endAt = startAt + durationSec;
    const offsetSteps = Math.max(0, Math.floor((opts.startOffsetSec ?? 0) / stepDur));
    let step = song.loop ? offsetSteps % song.totalSteps : offsetSteps;
    let t = startAt;

    while (t < endAt) {
      if (step >= song.totalSteps) {
        if (song.loop) {
          step = 0;
        } else {
          break;
        }
      }
      this.scheduleStep(song, step, t, stepDur);
      t += stepDur;
      step += 1;
    }
  }

  /**
   * Render any SnesMidiSong offline into a 16-bit stereo PCM WAV data URL
   * so battle playback uses a single AudioBufferSourceNode (~0.1% CPU, zero stutter).
   */
  public static async renderSongToWavDataUrl(song: SnesMidiSong, sampleRate = 32000): Promise<{ dataUrl: string; durationSec: number; bytes: number }> {
    const stepDur = 60 / song.bpm / 4;
    const durationSec = Math.max(1, song.totalSteps * stepDur);
    const tailSec = song.loop ? 0 : 1.8;
    const totalSamples = Math.max(1, Math.ceil((durationSec + tailSec) * sampleRate));
    const offCtx = new OfflineAudioContext(2, totalSamples, sampleRate);

    // Seeded noise buffer for snare/hat/taiko/flute
    const nLen = Math.floor(sampleRate * 0.5);
    const noiseBuf = offCtx.createBuffer(1, nLen, sampleRate);
    const nd = noiseBuf.getChannelData(0);
    let seed = 918273;
    for (let i = 0; i < nLen; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      nd[i] = (seed / 0xffffffff) * 2 - 1;
    }

    const tempPlayer = new SnesMidiEngine();
    // Ryan 22 Des 2026: bake musik di 30% volume supaya hasil baking
    // tidak terlalu kencang di game (dulu 0.85 = full; 1/2 masih kencang).
    // Naik 20% dari 30% -> 36% (0.3 * 1.2).
    tempPlayer.volume = 0.85 * 0.3 * 1.2;
    tempPlayer.muted = false;
    tempPlayer.bindContext(offCtx, noiseBuf);
    if (tempPlayer.echoSend) {
      tempPlayer.echoSend.gain.setValueAtTime(song.echoWet, 0);
    }

    let t = 0;
    for (let step = 0; step < song.totalSteps; step++) {
      tempPlayer.scheduleStep(song, step, t, stepDur);
      t += stepDur;
    }

    const rendered = await offCtx.startRendering();
    const wavBuf = encodeAudioBufferToWav(rendered);
    return {
      dataUrl: arrayBufferToBase64DataUrl(wavBuf, 'audio/wav'),
      durationSec: rendered.duration,
      bytes: wavBuf.byteLength,
    };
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

    if (inst === 'taiko') {
      // 3-layer orchestral war drum: deep sub boom + resonant wood body + leather mallet crack
      const sub = ctx.createOscillator();
      const subG = ctx.createGain();
      sub.type = 'sine';
      const baseF = midiNote > 48 ? 132 : 94;
      sub.frequency.setValueAtTime(baseF, time);
      sub.frequency.exponentialRampToValueAtTime(30, time + 0.32);
      subG.gain.setValueAtTime(gainAmt * 1.45, time);
      subG.gain.exponentialRampToValueAtTime(0.001, time + 0.38);
      sub.connect(subG);
      this.routeOut(subG, pan, true);
      sub.start(time);
      sub.stop(time + 0.4);

      const body = ctx.createOscillator();
      const bodyG = ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(baseF * 1.65, time);
      body.frequency.exponentialRampToValueAtTime(baseF * 0.55, time + 0.14);
      bodyG.gain.setValueAtTime(gainAmt * 0.65, time);
      bodyG.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
      body.connect(bodyG);
      this.routeOut(bodyG, pan, true);
      body.start(time);
      body.stop(time + 0.2);

      if (this.noiseBuf) {
        const atk = ctx.createBufferSource();
        atk.buffer = this.noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(620, time);
        bp.Q.value = 1.6;
        const ag = ctx.createGain();
        ag.gain.setValueAtTime(gainAmt * 0.55, time);
        ag.gain.exponentialRampToValueAtTime(0.001, time + 0.055);
        atk.connect(bp);
        bp.connect(ag);
        this.routeOut(ag, pan, true);
        atk.start(time, 0.02, 0.07);
      }
      return;
    }

    const freq = midiToFreq(midiNote);
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    if (inst === 'plucked') {
      // Harp / Koto / Guzheng: fundamental + bright octave overtone + crisp pluck transient
      const over = ctx.createOscillator();
      const overG = ctx.createGain();
      osc.type = 'triangle';
      over.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);
      over.frequency.setValueAtTime(freq * 2, time);
      overG.gain.setValueAtTime(0.28, time);
      overG.gain.exponentialRampToValueAtTime(0.001, time + Math.min(dur, 0.18));

      filter.type = 'lowpass';
      filter.Q.value = 1.2;
      filter.frequency.setValueAtTime(Math.min(6200, freq * 7), time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.45), time + Math.min(dur, 0.35));

      const tail = Math.min(0.95, Math.max(0.2, dur * 1.15));
      env.gain.setValueAtTime(0.001, time);
      env.gain.linearRampToValueAtTime(gainAmt * 1.15, time + 0.004);
      env.gain.exponentialRampToValueAtTime(0.001, time + tail);

      osc.connect(filter);
      over.connect(overG);
      overG.connect(filter);
      filter.connect(env);
      this.routeOut(env, pan, true);
      osc.start(time);
      over.start(time);
      osc.stop(time + tail + 0.03);
      over.stop(time + tail + 0.03);
      return;
    }

    if (inst === 'flute') {
      // Expressive concert flute: warm sine + faint octave + airy breath noise + vibrato
      const harm = ctx.createOscillator();
      const harmG = ctx.createGain();
      osc.type = 'sine';
      harm.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      harm.frequency.setValueAtTime(freq * 2, time);
      harmG.gain.value = 0.16;

      filter.type = 'lowpass';
      filter.frequency.value = 3100;
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.frequency.value = 5.3;
      lfoG.gain.value = freq * 0.011;
      lfo.connect(lfoG);
      lfoG.connect(osc.frequency);
      lfoG.connect(harm.frequency);
      lfo.start(time + 0.07);
      lfo.stop(time + dur + 0.04);

      env.gain.setValueAtTime(0.001, time);
      env.gain.linearRampToValueAtTime(gainAmt * 0.92, time + 0.06);
      env.gain.setValueAtTime(gainAmt * 0.8, time + Math.max(0.07, dur * 0.8));
      env.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.08);
      osc.connect(filter);
      harm.connect(harmG);
      harmG.connect(filter);
      filter.connect(env);
      this.routeOut(env, pan, true);
      osc.start(time);
      harm.start(time);
      osc.stop(time + dur + 0.1);
      harm.stop(time + dur + 0.1);

      if (this.noiseBuf) {
        const breath = ctx.createBufferSource();
        breath.buffer = this.noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = Math.min(4800, freq * 2.4);
        bp.Q.value = 3.0;
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(0.001, time);
        bg.gain.linearRampToValueAtTime(gainAmt * 0.11, time + 0.025);
        bg.gain.exponentialRampToValueAtTime(0.001, time + Math.min(dur, 0.12));
        breath.connect(bp);
        bp.connect(bg);
        this.routeOut(bg, pan, true);
        breath.start(time, 0.04, Math.min(dur, 0.14));
      }
      return;
    }

    if (inst === 'synth_lead') {
      const osc2 = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc2.type = 'square';
      osc.frequency.setValueAtTime(freq * 0.996, time);
      osc2.frequency.setValueAtTime(freq * 1.004, time);
      filter.type = 'lowpass';
      filter.Q.value = 2.6;
      filter.frequency.setValueAtTime(4200, time);
      filter.frequency.exponentialRampToValueAtTime(1350, time + Math.min(dur, 0.3));
      env.gain.setValueAtTime(0.001, time);
      env.gain.linearRampToValueAtTime(gainAmt * 0.72, time + 0.008);
      env.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.04);
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(env);
      this.routeOut(env, pan, true);
      osc.start(time);
      osc2.start(time);
      osc.stop(time + dur + 0.05);
      osc2.stop(time + dur + 0.05);
      return;
    }

    if (inst === 'bass') {
      // Rich orchestral contrabass: warm sawtooth + pure sub-sine anchor
      const sub = ctx.createOscillator();
      const subG = ctx.createGain();
      osc.type = 'sawtooth';
      sub.type = 'sine';
      osc.frequency.setValueAtTime(freq, time);
      sub.frequency.setValueAtTime(freq, time);
      subG.gain.value = 0.65;
      filter.type = 'lowpass';
      filter.Q.value = 1.4;
      filter.frequency.setValueAtTime(1250, time);
      filter.frequency.exponentialRampToValueAtTime(320, time + Math.min(dur, 0.18));
      env.gain.setValueAtTime(0.001, time);
      env.gain.linearRampToValueAtTime(gainAmt * 1.05, time + 0.01);
      env.gain.exponentialRampToValueAtTime(gainAmt * 0.6, time + dur * 0.68);
      env.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.04);
      osc.connect(filter);
      sub.connect(subG);
      subG.connect(env);
      filter.connect(env);
      this.routeOut(env, pan, false);
      osc.start(time);
      sub.start(time);
      osc.stop(time + dur + 0.05);
      sub.stop(time + dur + 0.05);
      return;
    }

    if (inst === 'arp') {
      osc.type = 'triangle';
      const o2 = ctx.createOscillator();
      o2.type = 'square';
      const o2g = ctx.createGain();
      o2g.gain.value = 0.28;
      osc.frequency.setValueAtTime(freq, time);
      o2.frequency.setValueAtTime(freq * 1.003, time);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3600, time);
      filter.frequency.exponentialRampToValueAtTime(1400, time + dur);
      env.gain.setValueAtTime(0.001, time);
      env.gain.linearRampToValueAtTime(gainAmt * 0.95, time + 0.005);
      env.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.03);
      osc.connect(filter);
      o2.connect(o2g);
      o2g.connect(filter);
      filter.connect(env);
      this.routeOut(env, pan, true);
      osc.start(time);
      o2.start(time);
      osc.stop(time + dur + 0.04);
      o2.stop(time + dur + 0.04);
      return;
    }

    if (inst === 'brass' || inst === 'lead') {
      // 2-voice detuned orchestral horn section (lighter CPU under heavy battle SFX) + brass filter swell
      const osc2 = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc2.type = 'triangle';
      osc.frequency.setValueAtTime(freq * 0.996, time);
      osc2.frequency.setValueAtTime(freq * 1.004, time);
      filter.type = 'lowpass';
      filter.Q.value = inst === 'brass' ? 2.4 : 1.5;
      filter.frequency.setValueAtTime(inst === 'brass' ? 520 : 2800, time);
      filter.frequency.exponentialRampToValueAtTime(inst === 'brass' ? 3600 : 2400, time + (inst === 'brass' ? 0.08 : 0.05));
      filter.frequency.exponentialRampToValueAtTime(inst === 'brass' ? 1900 : 1800, time + Math.max(0.14, dur * 0.85));

      if (dur > 0.22) {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = 5.5;
        lfoGain.gain.value = freq * 0.007;
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        lfoGain.connect(osc2.frequency);
        lfo.start(time + 0.09);
        lfo.stop(time + dur + 0.04);
      }

      env.gain.setValueAtTime(0.001, time);
      env.gain.linearRampToValueAtTime(gainAmt * 0.72, time + (inst === 'brass' ? 0.042 : 0.018));
      env.gain.setValueAtTime(gainAmt * 0.62, time + dur * 0.82);
      env.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.07);

      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(env);
      this.routeOut(env, pan, true);
      osc.start(time);
      osc2.start(time);
      osc.stop(time + dur + 0.09);
      osc2.stop(time + dur + 0.09);
      return;
    }

    // strings & pad: 2-voice detuned ensemble + warm sub-octave cello/choral body
    const osc2 = ctx.createOscillator();
    const subO = ctx.createOscillator();
    const subG = ctx.createGain();
    osc.type = inst === 'pad' ? 'triangle' : 'sawtooth';
    osc2.type = inst === 'pad' ? 'sine' : 'sawtooth';
    subO.type = 'sine';
    osc.frequency.setValueAtTime(freq * 0.994, time);
    osc2.frequency.setValueAtTime(freq * 1.006, time);
    subO.frequency.setValueAtTime(freq * 0.5, time);
    subG.gain.value = inst === 'pad' ? 0.28 : 0.34;
    filter.type = 'lowpass';
    filter.Q.value = 0.8;
    filter.frequency.value = inst === 'pad' ? 1450 : 2100;

    const atk = inst === 'pad' ? 0.22 : 0.095;
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(gainAmt * 0.52, time + atk);
    env.gain.setValueAtTime(gainAmt * 0.44, time + dur * 0.8);
    env.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.22);

    osc.connect(filter);
    osc2.connect(filter);
    subO.connect(subG);
    subG.connect(filter);
    filter.connect(env);
    this.routeOut(env, pan, true);
    osc.start(time);
    osc2.start(time);
    subO.start(time);
    osc.stop(time + dur + 0.24);
    osc2.stop(time + dur + 0.24);
    subO.stop(time + dur + 0.24);
  }
}

export function getBuiltinSong(trackId: SnesTrackId): SnesMidiSong {
  return SONGS[trackId];
}

export function encodeAudioBufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const numCh = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const dataSize = numFrames * numCh * bytesPerSample;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numCh * bytesPerSample, true);
  view.setUint16(32, numCh * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const chData: Float32Array[] = [];
  for (let c = 0; c < numCh; c++) chData.push(buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, chData[c][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return ab;
}

function arrayBufferToBase64DataUrl(ab: ArrayBuffer, mime: string): string {
  const bytes = new Uint8Array(ab);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(bin)}`;
}
