/** Steampunk theme audio: 4 music slots (SNES 8-channel sequencer) + 8 SFX patches. */

type Note = [number, number, number, number];
type Chan = { instrument: string; pan: number; gain: number; notes: Note[] };
export type Song = { id: string; bpm: number; totalSteps: number; loop: boolean; echoWet: number; channels: Chan[] };
type Layer = { kind: 'tone' | 'noise'; wave?: 'sine' | 'square' | 'sawtooth' | 'triangle'; filter?: 'lowpass' | 'bandpass' | 'highpass'; fStart: number; fEnd?: number; q?: number; dur: number; delay?: number; gain: number };
export type SfxPatch = { label: string; layers: Layer[] };

/** Chord tones for a bar of 16 steps: helper to spread notes on a grid. */
function chord(root: number, quality: 'min' | 'maj', steps: number, start: number, dur: number, vel: number, gap: number): Note[] {
  const ints = quality === 'min' ? [0, 3, 7] : [0, 4, 7];
  const out: Note[] = [];
  for (let s = start; s < steps; s += gap) for (const iv of ints) out.push([s, root + iv, dur, vel]);
  return out;
}

/** 16th-note arpeggio over a chord (3-note cycle) for N steps. */
function arp(root: number, quality: 'min' | 'maj', from: number, count: number, dur: number, vel: number, pattern: number[], octave = 0): Note[] {
  const ints = quality === 'min' ? [0, 3, 7] : [0, 4, 7];
  const out: Note[] = [];
  for (let i = 0; i < count; i++) out.push([from + i, root + ints[pattern[i % pattern.length]] + octave, dur, vel]);
  return out;
}

function menuSong(themeId: string): Song {
  const steps = 64;
  const bars = [{ root: 50, q: 'min' as const }, { root: 46, q: 'maj' as const }, { root: 53, q: 'maj' as const }, { root: 48, q: 'maj' as const }];
  const pad: Note[] = [];
  const strings: Note[] = [];
  const bass: Note[] = [];
  const pluck: Note[] = [];
  bars.forEach((b, i) => {
    const s = i * 16;
    pad.push(...chord(b.root + 12, b.q, steps, s, 16, 68, 16));
    strings.push([s, b.root, 16, 58], [s, b.root + 7, 16, 56]);
    bass.push([s, b.root - 12, 2, 92], [s + 6, b.root - 5, 2, 76], [s + 8, b.root - 12, 2, 88], [s + 12, b.root - 5, 2, 80]);
    pluck.push(...arp(b.root + 12, b.q, s, 16, 2, 62, [0, 1, 2, 1], 12));
  });
  const lead: Note[] = [
    [0, 69, 4, 88], [4, 74, 4, 94], [8, 72, 4, 90], [12, 70, 2, 84], [14, 69, 2, 82],
    [16, 65, 4, 86], [20, 70, 4, 92], [24, 69, 4, 90], [28, 65, 4, 84],
    [32, 72, 4, 90], [36, 77, 4, 96], [40, 76, 4, 92], [44, 72, 4, 86],
    [48, 67, 4, 88], [52, 72, 4, 92], [56, 76, 4, 96], [60, 72, 4, 88],
  ];
  const snare: Note[] = [];
  for (let bar = 0; bar < 4; bar++) snare.push([bar * 16 + 4, 38, 1, 42], [bar * 16 + 12, 38, 1, 50]);
  return {
    id: `${themeId}_menu`, bpm: 96, totalSteps: steps, loop: true, echoWet: 0.28,
    channels: [
      { instrument: 'pad', pan: 0.0, gain: 0.14, notes: pad },
      { instrument: 'strings', pan: -0.3, gain: 0.15, notes: strings },
      { instrument: 'bass', pan: 0.0, gain: 0.19, notes: bass },
      { instrument: 'plucked', pan: 0.38, gain: 0.1, notes: pluck },
      { instrument: 'flute', pan: -0.2, gain: 0.2, notes: lead },
      { instrument: 'snare', pan: 0.15, gain: 0.06, notes: snare },
    ],
  };
}

function battleSong(themeId: string): Song {
  const steps = 128;
  const bars = [
    { root: 50, q: 'min' as const }, { root: 50, q: 'min' as const }, { root: 46, q: 'maj' as const }, { root: 48, q: 'maj' as const },
    { root: 50, q: 'min' as const }, { root: 53, q: 'maj' as const }, { root: 46, q: 'maj' as const }, { root: 45, q: 'maj' as const },
  ];
  const strings: Note[] = [], pluck: Note[] = [], bass: Note[] = [], kick: Note[] = [], snare: Note[] = [], taiko: Note[] = [], hat: Note[] = [];
  bars.forEach((b, i) => {
    const s = i * 16;
    strings.push(...arp(b.root + 12, b.q, s, 16, 1, 78, [0, 1, 2, 1]));
    pluck.push(...arp(b.root + 12, b.q, s, 16, 2, 68, [2, 1, 0, 1], 12));
    for (let e = 0; e < 16; e += 2) bass.push([s + e, b.root - 12 + (e === 6 || e === 14 ? 7 : 0), 2, e % 4 === 0 ? 104 : 90]);
    kick.push([s, 36, 2, 112], [s + 8, 36, 2, 104]);
    snare.push([s + 4, 38, 1, 96], [s + 12, 38, 1, 100], [s + 14, 38, 1, 66]);
    if (i % 2 === 1) snare.push([s + 15, 38, 1, 78]);
    taiko.push([s, 43, 2, 114], [s + 8, 43, 2, 102], [s + 10, 43, 1, 84]);
    for (let e = 2; e < 16; e += 4) hat.push([s + e, 42, 1, 46]);
  });
  const lead: Note[] = [
    [0, 74, 4, 112], [4, 77, 2, 100], [6, 74, 4, 108], [10, 72, 2, 96], [12, 74, 4, 104],
    [16, 69, 4, 108], [20, 74, 4, 104], [24, 77, 4, 110], [28, 76, 2, 98], [30, 74, 2, 96],
    [32, 77, 4, 112], [36, 74, 4, 106], [40, 72, 2, 96], [42, 74, 2, 98], [44, 77, 4, 110],
    [48, 72, 4, 108], [52, 76, 4, 104], [56, 79, 4, 112], [60, 76, 4, 100],
    [64, 74, 4, 112], [68, 77, 2, 100], [70, 74, 4, 108], [74, 72, 2, 96], [76, 74, 4, 104],
    [80, 77, 4, 112], [84, 81, 4, 110], [88, 79, 4, 108], [92, 77, 4, 104],
    [96, 74, 4, 110], [100, 77, 4, 106], [104, 70, 4, 104], [108, 74, 4, 106],
    [112, 73, 4, 108], [116, 76, 4, 108], [120, 81, 4, 116], [124, 76, 2, 100], [126, 73, 2, 98],
  ];
  return {
    id: `${themeId}_battle`, bpm: 136, totalSteps: steps, loop: true, echoWet: 0.2,
    channels: [
      { instrument: 'brass', pan: -0.1, gain: 0.2, notes: lead },
      { instrument: 'strings', pan: -0.42, gain: 0.1, notes: strings },
      { instrument: 'plucked', pan: 0.42, gain: 0.09, notes: pluck },
      { instrument: 'bass', pan: 0.0, gain: 0.2, notes: bass },
      { instrument: 'kick', pan: 0.0, gain: 0.2, notes: kick },
      { instrument: 'snare', pan: 0.18, gain: 0.13, notes: snare },
      { instrument: 'taiko', pan: -0.22, gain: 0.2, notes: taiko },
      { instrument: 'hat', pan: 0.3, gain: 0.05, notes: hat },
    ],
  };
}

function victorySong(themeId: string): Song {
  const steps = 32;
  const lead: Note[] = [
    [0, 74, 4, 112], [4, 78, 4, 108], [8, 81, 6, 116], [14, 78, 2, 100],
    [16, 83, 4, 118], [20, 81, 4, 112], [24, 78, 4, 108], [28, 81, 4, 114],
  ];
  const strings: Note[] = [
    [0, 62, 8, 74], [0, 66, 8, 74], [0, 69, 8, 74],
    [8, 59, 8, 72], [8, 62, 8, 72], [8, 67, 8, 72],
    [16, 61, 8, 74], [16, 64, 8, 74], [16, 69, 8, 74],
    [24, 62, 8, 78], [24, 66, 8, 78], [24, 69, 8, 78],
  ];
  const bass: Note[] = [[0, 38, 6, 96], [8, 31, 6, 90], [16, 33, 6, 92], [24, 38, 8, 100]];
  const taiko: Note[] = [[0, 43, 2, 108], [8, 43, 2, 96], [16, 43, 2, 104], [24, 43, 2, 110], [26, 43, 1, 90], [28, 43, 2, 108], [30, 43, 2, 112]];
  const snare: Note[] = [[8, 38, 1, 84], [16, 38, 1, 88], [24, 38, 1, 92], [28, 38, 1, 74], [29, 38, 1, 80], [30, 38, 1, 90], [31, 38, 1, 100]];
  const flute: Note[] = [[24, 86, 2, 96], [26, 90, 2, 100], [28, 93, 4, 108]];
  return {
    id: `${themeId}_victory`, bpm: 116, totalSteps: steps, loop: false, echoWet: 0.3,
    channels: [
      { instrument: 'brass', pan: -0.08, gain: 0.22, notes: lead },
      { instrument: 'strings', pan: -0.3, gain: 0.15, notes: strings },
      { instrument: 'bass', pan: 0.0, gain: 0.18, notes: bass },
      { instrument: 'taiko', pan: 0.12, gain: 0.2, notes: taiko },
      { instrument: 'snare', pan: 0.25, gain: 0.11, notes: snare },
      { instrument: 'flute', pan: 0.3, gain: 0.18, notes: flute },
    ],
  };
}

function defeatSong(themeId: string): Song {
  const steps = 32;
  const strings: Note[] = [
    [0, 50, 16, 66], [0, 53, 16, 64], [0, 57, 16, 64],
    [16, 46, 16, 60], [16, 50, 16, 58], [16, 53, 16, 58],
  ];
  const pad: Note[] = [
    [0, 62, 14, 72], [0, 65, 14, 72], [0, 69, 14, 72],
    [16, 58, 16, 68], [16, 62, 16, 68], [16, 65, 16, 68],
  ];
  const brass: Note[] = [[0, 69, 6, 84], [8, 65, 6, 78], [16, 67, 6, 80], [24, 62, 8, 74]];
  const bass: Note[] = [[0, 38, 8, 82], [8, 34, 8, 74], [16, 34, 8, 78], [24, 31, 8, 70]];
  const taiko: Note[] = [[0, 43, 2, 94], [16, 43, 2, 86], [28, 43, 2, 76]];
  const flute: Note[] = [[0, 74, 6, 74], [8, 72, 6, 68], [16, 70, 6, 70], [24, 69, 8, 64]];
  return {
    id: `${themeId}_defeat`, bpm: 72, totalSteps: steps, loop: false, echoWet: 0.38,
    channels: [
      { instrument: 'strings', pan: -0.25, gain: 0.18, notes: strings },
      { instrument: 'pad', pan: 0.0, gain: 0.14, notes: pad },
      { instrument: 'brass', pan: 0.15, gain: 0.16, notes: brass },
      { instrument: 'bass', pan: 0.0, gain: 0.17, notes: bass },
      { instrument: 'taiko', pan: 0.1, gain: 0.16, notes: taiko },
      { instrument: 'flute', pan: -0.15, gain: 0.16, notes: flute },
    ],
  };
}

export function buildMusic(themeId: string): { menu: Song; battle: Song; victory: Song; defeat: Song } {
  return { menu: menuSong(themeId), battle: battleSong(themeId), victory: victorySong(themeId), defeat: defeatSong(themeId) };
}

export function buildSfx(): Record<string, SfxPatch> {
  return {
    ranged: {
      label: 'Desing Peluru Uap',
      layers: [
        { kind: 'tone', wave: 'sawtooth', fStart: 1400, fEnd: 240, dur: 0.14, gain: 0.11 },
        { kind: 'noise', filter: 'bandpass', fStart: 3200, fEnd: 900, q: 3.0, dur: 0.08, gain: 0.07 },
        { kind: 'tone', wave: 'square', fStart: 700, fEnd: 120, dur: 0.18, delay: 0.02, gain: 0.05 },
      ],
    },
    melee: {
      label: 'Tebasan Baja Berdesing',
      layers: [
        { kind: 'noise', filter: 'bandpass', fStart: 2400, fEnd: 600, q: 2.2, dur: 0.12, gain: 0.1 },
        { kind: 'tone', wave: 'triangle', fStart: 620, fEnd: 180, dur: 0.16, gain: 0.08 },
        { kind: 'tone', wave: 'sine', fStart: 1900, fEnd: 900, dur: 0.1, gain: 0.05 },
      ],
    },
    heavyArtillery: {
      label: 'Meriam Berat Uap',
      layers: [
        { kind: 'tone', wave: 'sine', fStart: 110, fEnd: 32, dur: 0.9, gain: 0.38 },
        { kind: 'noise', filter: 'lowpass', fStart: 900, fEnd: 140, q: 1.2, dur: 0.8, gain: 0.3 },
        { kind: 'noise', filter: 'bandpass', fStart: 420, fEnd: 90, q: 1.5, dur: 1.1, delay: 0.05, gain: 0.16 },
        { kind: 'tone', wave: 'sawtooth', fStart: 90, fEnd: 40, dur: 0.5, gain: 0.16 },
      ],
    },
    directArtillery: {
      label: 'Meriam Lurus Bergerak',
      layers: [
        { kind: 'tone', wave: 'sine', fStart: 160, fEnd: 50, dur: 0.5, gain: 0.32 },
        { kind: 'noise', filter: 'lowpass', fStart: 1400, fEnd: 240, q: 1.4, dur: 0.4, gain: 0.22 },
        { kind: 'tone', wave: 'square', fStart: 220, fEnd: 80, dur: 0.22, gain: 0.1 },
        { kind: 'noise', filter: 'bandpass', fStart: 2800, fEnd: 700, q: 2.5, dur: 0.12, gain: 0.08 },
      ],
    },
    horn: {
      label: 'Terompet Uap',
      layers: [
        { kind: 'tone', wave: 'sawtooth', fStart: 196, fEnd: 247, dur: 0.75, gain: 0.16 },
        { kind: 'tone', wave: 'sawtooth', fStart: 98, fEnd: 123, dur: 0.75, gain: 0.12 },
        { kind: 'tone', wave: 'triangle', fStart: 294, fEnd: 370, dur: 0.7, gain: 0.06 },
        { kind: 'noise', filter: 'bandpass', fStart: 600, fEnd: 900, q: 2.0, dur: 0.5, gain: 0.04 },
      ],
    },
    drum: {
      label: 'Tambur Perang',
      layers: [
        { kind: 'tone', wave: 'sine', fStart: 96, fEnd: 54, dur: 0.28, gain: 0.3 },
        { kind: 'noise', filter: 'lowpass', fStart: 700, fEnd: 220, q: 1.0, dur: 0.16, gain: 0.14 },
        { kind: 'tone', wave: 'triangle', fStart: 180, fEnd: 90, dur: 0.14, delay: 0.16, gain: 0.1 },
        { kind: 'tone', wave: 'sine', fStart: 90, fEnd: 48, dur: 0.3, delay: 0.26, gain: 0.22 },
      ],
    },
    collapse: {
      label: 'Runtuh Batu Bata Uap',
      layers: [
        { kind: 'noise', filter: 'lowpass', fStart: 1200, fEnd: 120, q: 0.9, dur: 1.1, gain: 0.28 },
        { kind: 'tone', wave: 'sine', fStart: 70, fEnd: 28, dur: 1.0, gain: 0.26 },
        { kind: 'noise', filter: 'bandpass', fStart: 500, fEnd: 160, q: 1.3, dur: 0.9, delay: 0.12, gain: 0.16 },
        { kind: 'noise', filter: 'highpass', fStart: 2400, fEnd: 1200, q: 0.8, dur: 0.35, gain: 0.08 },
        { kind: 'tone', wave: 'sawtooth', fStart: 130, fEnd: 42, dur: 0.6, delay: 0.08, gain: 0.1 },
      ],
    },
    click: {
      label: 'Klik Roda Gigi',
      layers: [
        { kind: 'tone', wave: 'square', fStart: 880, fEnd: 1320, dur: 0.045, gain: 0.09 },
        { kind: 'noise', filter: 'highpass', fStart: 4200, fEnd: 2600, q: 1.0, dur: 0.035, gain: 0.06 },
        { kind: 'tone', wave: 'sine', fStart: 1760, fEnd: 980, dur: 0.06, delay: 0.02, gain: 0.05 },
      ],
    },
  };
}
