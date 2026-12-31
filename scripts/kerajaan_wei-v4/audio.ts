/**
 * Kerajaan Wei — SNES MIDI music (4 slots, D major pentatonic) & SFX (8 slots).
 * Uses valid SnesMidiSong tuples [step16th, midi, dur16th, vel] and public/audio samples + synth fallback.
 */
import type { P } from './kit.ts';

type Note = [number, number, number, number]; // [step16th, midi, dur16th, vel]

// D major pentatonic: D E F# A B
const PENT = [62, 64, 66, 69, 71];
const stepNote = (base: number, k: number): number =>
  base + 12 * Math.floor(k / 5) + PENT[((k % 5) + 5) % 5] - PENT[0];

function repeat(pattern: Note[], barSteps: number, bars: number, transpose: number[] = [0]): Note[] {
  const out: Note[] = [];
  for (let b = 0; b < bars; b++) {
    const tr = transpose[b % transpose.length] ?? 0;
    for (const [s, m, d, v] of pattern) out.push([s + b * barSteps, m + tr, d, v]);
  }
  return out;
}

function menuMusic() {
  const bars = 8;
  const totalSteps = bars * 16;
  const flute: Note[] = [];
  const phrases = [0, 2, 4, 3, 2, 1, 3, 2];
  for (let b = 0; b < bars; b++) {
    const p = phrases[b % phrases.length];
    const s = b * 16;
    flute.push([s, stepNote(74, p), 5, 88]);
    flute.push([s + 6, stepNote(74, p + 1), 2, 76]);
    flute.push([s + 8, stepNote(74, p + 2), 4, 82]);
    if (b % 2 === 1) flute.push([s + 12, stepNote(74, p), 4, 72]);
  }
  const pluck = repeat(
    [[0, 62, 2, 68], [2, 66, 2, 60], [4, 69, 2, 70], [6, 66, 2, 60], [8, 71, 2, 68], [10, 69, 2, 62], [12, 66, 2, 66], [14, 64, 2, 58]],
    16,
    bars,
    [0, -3, -5, -7],
  );
  const bass = repeat([[0, 38, 12, 78], [12, 45, 4, 68]], 16, bars, [0, 0, -5, -2]);
  const pad: Note[] = [
    [0, 62, 64, 52], [0, 69, 64, 46],
    [64, 66, 64, 50], [64, 74, 64, 44],
  ];
  const taiko: Note[] = [[0, 36, 2, 72], [64, 36, 2, 68], [124, 36, 2, 56]];
  return {
    id: 'kerajaan_wei_menu',
    bpm: 78,
    totalSteps,
    loop: true,
    echoWet: 0.36,
    channels: [
      { instrument: 'flute', pan: 0.15, gain: 0.32, notes: flute },
      { instrument: 'plucked', pan: -0.25, gain: 0.25, notes: pluck },
      { instrument: 'pad', pan: 0, gain: 0.18, notes: pad },
      { instrument: 'bass', pan: 0, gain: 0.24, notes: bass },
      { instrument: 'taiko', pan: -0.1, gain: 0.2, notes: taiko },
    ],
  };
}

function battleMusic() {
  const bars = 8;
  const totalSteps = bars * 16;
  const taiko = repeat([[0, 36, 2, 112], [6, 36, 1, 76], [8, 38, 2, 94], [12, 36, 2, 102], [14, 38, 1, 78]], 16, bars);
  const kick = repeat([[0, 36, 2, 86], [8, 36, 2, 72]], 16, bars);
  const snare = repeat([[4, 38, 2, 60], [12, 38, 2, 74], [14, 38, 1, 48]], 16, bars);
  const ostinato = repeat([[0, 62, 2, 72], [2, 62, 2, 64], [4, 66, 2, 74], [6, 62, 2, 64], [8, 64, 2, 70], [10, 62, 2, 64], [12, 66, 2, 74], [14, 69, 2, 78]], 16, bars);
  const brass = repeat([[0, 50, 6, 104], [0, 57, 6, 94], [8, 55, 4, 90], [12, 57, 4, 86]], 16, bars, [0, 0, 2, 0, 0, 0, 5, 0]);
  const flute = repeat([[0, 74, 2, 80], [2, 76, 2, 78], [4, 78, 4, 86], [8, 76, 2, 76], [10, 74, 2, 76], [12, 71, 4, 74]], 32, 4);
  const bass = repeat([[0, 38, 2, 96], [4, 38, 2, 70], [10, 38, 2, 74], [12, 45, 2, 82]], 16, bars);
  const pluck = repeat([[8, 71, 1, 66], [9, 69, 1, 62], [10, 66, 1, 66], [11, 64, 1, 60], [12, 62, 1, 66], [13, 64, 1, 62], [14, 66, 1, 68], [15, 69, 1, 70]], 16, bars);
  return {
    id: 'kerajaan_wei_battle',
    bpm: 132,
    totalSteps,
    loop: true,
    echoWet: 0.26,
    channels: [
      { instrument: 'taiko', pan: 0, gain: 0.4, notes: taiko },
      { instrument: 'kick', pan: 0, gain: 0.28, notes: kick },
      { instrument: 'snare', pan: 0.15, gain: 0.2, notes: snare },
      { instrument: 'strings', pan: -0.2, gain: 0.2, notes: ostinato },
      { instrument: 'brass', pan: -0.25, gain: 0.3, notes: brass },
      { instrument: 'flute', pan: 0.2, gain: 0.26, notes: flute },
      { instrument: 'bass', pan: 0, gain: 0.28, notes: bass },
      { instrument: 'plucked', pan: 0.3, gain: 0.22, notes: pluck },
    ],
  };
}

function victoryMusic() {
  const bars = 4;
  const totalSteps = bars * 16;
  const fanfare: Note[] = [
    [0, 62, 2, 108], [2, 66, 2, 104], [4, 69, 2, 108], [6, 74, 6, 115], [12, 71, 2, 98], [14, 74, 2, 104],
    [16, 62, 2, 108], [18, 66, 2, 104], [20, 69, 2, 108], [22, 74, 6, 115], [28, 71, 2, 98], [30, 74, 2, 104],
    [32, 78, 4, 115], [36, 76, 2, 104], [38, 74, 2, 104], [40, 78, 8, 120],
    [48, 74, 14, 106], [48, 69, 14, 92], [48, 62, 14, 92],
  ];
  const lead = repeat([[0, 86, 2, 76], [2, 83, 2, 72], [4, 81, 2, 76], [6, 86, 2, 78], [8, 83, 2, 72], [10, 81, 2, 72], [12, 78, 2, 70], [14, 81, 2, 74]], 16, bars);
  const strings: Note[] = [[0, 62, 32, 66], [0, 69, 32, 60], [32, 66, 32, 68], [32, 74, 32, 62], [0, 64, 64, 56]];
  const taiko = repeat([[0, 36, 2, 102], [8, 38, 2, 80], [12, 36, 2, 88], [14, 38, 2, 70]], 16, bars);
  const bass = repeat([[0, 50, 4, 88], [8, 45, 4, 74], [12, 50, 4, 80]], 16, bars);
  return {
    id: 'kerajaan_wei_victory',
    bpm: 108,
    totalSteps,
    loop: false,
    echoWet: 0.3,
    channels: [
      { instrument: 'brass', pan: 0, gain: 0.38, notes: fanfare },
      { instrument: 'lead', pan: 0.2, gain: 0.22, notes: lead },
      { instrument: 'strings', pan: -0.2, gain: 0.22, notes: strings },
      { instrument: 'taiko', pan: 0, gain: 0.34, notes: taiko },
      { instrument: 'bass', pan: 0, gain: 0.26, notes: bass },
    ],
  };
}

function defeatMusic() {
  const bars = 4;
  const totalSteps = bars * 16;
  const flute: Note[] = [
    [0, 69, 8, 76], [10, 66, 6, 64],
    [16, 66, 8, 72], [26, 64, 6, 62],
    [32, 64, 8, 68], [42, 62, 6, 58],
    [48, 62, 14, 64],
  ];
  const strings: Note[] = [[0, 45, 32, 64], [0, 52, 32, 56], [32, 43, 32, 64], [32, 50, 32, 56]];
  const bass: Note[] = [[0, 38, 16, 76], [16, 38, 16, 72], [32, 36, 16, 72], [48, 36, 16, 64]];
  const taiko: Note[] = [[0, 36, 2, 74], [32, 36, 2, 66], [60, 36, 2, 54]];
  return {
    id: 'kerajaan_wei_defeat',
    bpm: 64,
    totalSteps,
    loop: false,
    echoWet: 0.38,
    channels: [
      { instrument: 'flute', pan: 0.1, gain: 0.32, notes: flute },
      { instrument: 'strings', pan: 0, gain: 0.26, notes: strings },
      { instrument: 'bass', pan: 0, gain: 0.24, notes: bass },
      { instrument: 'taiko', pan: 0, gain: 0.22, notes: taiko },
    ],
  };
}

export function buildMusic(): Record<string, unknown> {
  return { menu: menuMusic(), battle: battleMusic(), victory: victoryMusic(), defeat: defeatMusic() };
}

export function buildSfx(): Record<string, unknown> {
  return {
    ranged: {
      label: 'Panah Wei',
      sample: 'arrow_shot.mp3',
      layers: [
        { kind: 'tone', wave: 'triangle', fStart: 220, fEnd: 110, dur: 0.16, gain: 0.35 },
        { kind: 'noise', filter: 'bandpass', fStart: 1800, fEnd: 900, q: 1.2, dur: 0.22, gain: 0.3 },
      ],
    },
    melee: {
      label: 'Denting Pedang Wei',
      sample: 'sword_clash.mp3',
      layers: [
        { kind: 'noise', filter: 'highpass', fStart: 2400, fEnd: 1200, q: 1.1, dur: 0.16, gain: 0.36 },
        { kind: 'tone', wave: 'square', fStart: 980, fEnd: 640, dur: 0.18, gain: 0.22 },
      ],
    },
    heavyArtillery: {
      label: 'Ledakan Artileri Berat',
      sample: 'explosion.mp3',
      layers: [
        { kind: 'tone', wave: 'sine', fStart: 92, fEnd: 30, dur: 0.85, gain: 0.45 },
        { kind: 'noise', filter: 'lowpass', fStart: 480, fEnd: 110, q: 0.8, dur: 0.95, gain: 0.45 },
        { kind: 'noise', filter: 'bandpass', fStart: 1400, fEnd: 400, q: 0.9, dur: 0.35, delay: 0.03, gain: 0.25 },
      ],
    },
    directArtillery: {
      label: 'Tembakan Balista',
      sample: 'arrow_shot.mp3',
      layers: [
        { kind: 'tone', wave: 'triangle', fStart: 340, fEnd: 140, dur: 0.3, gain: 0.38 },
        { kind: 'noise', filter: 'bandpass', fStart: 1400, fEnd: 600, q: 1.1, dur: 0.28, gain: 0.32 },
      ],
    },
    horn: {
      label: 'Tanduk Perang Wei',
      sample: 'war_horn.mp3',
      layers: [
        { kind: 'tone', wave: 'sawtooth', fStart: 196, fEnd: 196, dur: 1.1, gain: 0.32 },
        { kind: 'tone', wave: 'triangle', fStart: 294, fEnd: 294, dur: 1.1, delay: 0.04, gain: 0.24 },
      ],
    },
    drum: {
      label: 'Gendang Perang Wei',
      sample: 'war_drum.mp3',
      layers: [
        { kind: 'tone', wave: 'sine', fStart: 112, fEnd: 48, dur: 0.34, gain: 0.45 },
        { kind: 'noise', filter: 'lowpass', fStart: 700, fEnd: 220, q: 0.8, dur: 0.16, gain: 0.3 },
      ],
    },
    collapse: {
      label: 'Runtuhnya Benteng',
      sample: 'collapse.mp3',
      layers: [
        { kind: 'noise', filter: 'lowpass', fStart: 520, fEnd: 110, q: 0.7, dur: 1.1, gain: 0.45 },
        { kind: 'tone', wave: 'sine', fStart: 64, fEnd: 28, dur: 0.9, gain: 0.4 },
      ],
    },
    click: {
      label: 'Klik UI Wei',
      sample: 'ui_click.mp3',
      layers: [
        { kind: 'tone', wave: 'square', fStart: 1250, fEnd: 860, dur: 0.05, gain: 0.28 },
        { kind: 'noise', filter: 'highpass', fStart: 3200, fEnd: 2000, q: 0.7, dur: 0.04, gain: 0.16 },
      ],
    },
  };
}

export function buildFactions(): P {
  return {
    player: { id: 'wei', name: 'Kerajaan Wei', color: '#2c4f8f', accent: '#d6a63c', emblem: '魏' },
    enemy: { id: 'shu', name: 'Kerajaan Shu', color: '#8a3a2a', accent: '#d9b25a', emblem: '蜀' },
  };
}

export function buildUiTheme(): P {
  return {
    background: '#101a2c', panel: '#1b2c4a', panelDeep: '#132138', inset: '#0b1524',
    border: '#b08a3a', accent: '#e2b24a', accentText: '#1a1305', text: '#f4ecd9', textDim: '#b9c0cd',
  };
}
