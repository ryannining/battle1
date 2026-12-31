/**
 * Kerajaan Doraemon — SNES MIDI music (4 slots) & SFX (8 slots).
 * Bright, playful gadget-kingdom palette using valid SnesMidiSong tuples and public/audio samples + synth fallback.
 */
type Note = [number, number, number, number];

function repeat(pattern: Note[], barSteps: number, bars: number, transpose: number[] = [0]): Note[] {
  const out: Note[] = [];
  for (let b = 0; b < bars; b++) {
    const tr = transpose[b % transpose.length] ?? 0;
    for (const [s, m, d, v] of pattern) out.push([s + b * barSteps, m + tr, d, v]);
  }
  return out;
}

export const MUSIC = {
  menu: {
    id: 'kerajaan_doraemon_menu',
    bpm: 104,
    totalSteps: 64,
    loop: true,
    echoWet: 0.32,
    channels: [
      { instrument: 'plucked', pan: -0.2, gain: 0.28, notes: repeat([[0, 60, 2, 82], [2, 64, 2, 74], [4, 67, 2, 84], [6, 64, 2, 72], [8, 69, 2, 86], [10, 67, 2, 76], [12, 64, 2, 74], [14, 62, 2, 70]], 16, 4) },
      { instrument: 'flute', pan: 0.2, gain: 0.26, notes: [[0, 76, 4, 84], [6, 79, 2, 80], [8, 81, 4, 88], [12, 79, 4, 82], [16, 76, 6, 84], [24, 74, 8, 78], [32, 76, 4, 86], [38, 79, 2, 82], [40, 84, 6, 92], [48, 81, 4, 84], [52, 79, 4, 80], [56, 76, 8, 82]] },
      { instrument: 'pad', pan: 0, gain: 0.16, notes: [[0, 48, 16, 60], [0, 55, 16, 54], [16, 45, 16, 60], [16, 52, 16, 54], [32, 41, 16, 62], [32, 48, 16, 56], [48, 43, 16, 60], [48, 50, 16, 54]] },
      { instrument: 'bass', pan: 0, gain: 0.24, notes: repeat([[0, 36, 4, 84], [8, 43, 4, 74]], 16, 4, [0, -3, -7, -5]) },
      { instrument: 'hat', pan: 0.25, gain: 0.12, notes: repeat([[0, 42, 1, 60], [4, 42, 1, 56], [8, 42, 1, 60], [12, 42, 1, 56]], 16, 4) },
    ],
  },
  battle: {
    id: 'kerajaan_doraemon_battle',
    bpm: 128,
    totalSteps: 64,
    loop: true,
    echoWet: 0.24,
    channels: [
      { instrument: 'brass', pan: -0.2, gain: 0.3, notes: repeat([[0, 62, 2, 96], [2, 69, 2, 90], [4, 74, 4, 102], [8, 76, 2, 94], [10, 74, 2, 90], [12, 69, 2, 86], [14, 66, 2, 82]], 16, 4, [0, 0, 5, 0]) },
      { instrument: 'synth_lead', pan: 0.2, gain: 0.26, notes: repeat([[0, 74, 3, 94], [4, 76, 2, 88], [6, 78, 2, 92], [8, 81, 4, 98], [12, 78, 2, 88], [14, 76, 2, 84]], 16, 4) },
      { instrument: 'strings', pan: 0.15, gain: 0.18, notes: [[0, 50, 16, 68], [0, 57, 16, 62], [16, 46, 16, 68], [16, 53, 16, 62], [32, 43, 16, 70], [32, 50, 16, 64], [48, 45, 16, 72], [48, 52, 16, 66]] },
      { instrument: 'bass', pan: 0, gain: 0.28, notes: repeat([[0, 38, 2, 94], [4, 38, 2, 82], [8, 45, 2, 88], [12, 38, 2, 84]], 16, 4, [0, -4, -7, -5]) },
      { instrument: 'kick', pan: 0, gain: 0.34, notes: repeat([[0, 36, 2, 102], [6, 36, 2, 82], [10, 36, 2, 88]], 16, 4) },
      { instrument: 'snare', pan: 0.1, gain: 0.22, notes: repeat([[4, 38, 2, 82], [12, 38, 2, 88]], 16, 4) },
    ],
  },
  victory: {
    id: 'kerajaan_doraemon_victory',
    bpm: 132,
    totalSteps: 48,
    loop: false,
    echoWet: 0.28,
    channels: [
      { instrument: 'brass', pan: 0, gain: 0.36, notes: [[0, 67, 2, 102], [2, 71, 2, 98], [4, 74, 2, 104], [6, 79, 6, 112], [12, 78, 2, 98], [14, 79, 2, 104], [16, 83, 4, 112], [20, 81, 4, 104], [24, 79, 8, 114], [32, 74, 4, 104], [36, 79, 12, 116]] },
      { instrument: 'flute', pan: -0.2, gain: 0.24, notes: [[0, 74, 2, 84], [2, 79, 2, 82], [4, 83, 2, 86], [6, 86, 6, 94], [16, 91, 8, 96], [32, 86, 4, 88], [36, 91, 12, 98]] },
      { instrument: 'taiko', pan: 0, gain: 0.3, notes: repeat([[0, 36, 2, 96], [4, 36, 2, 82], [6, 36, 2, 88], [8, 38, 2, 92], [12, 36, 2, 88], [14, 38, 2, 84]], 16, 3) },
    ],
  },
  defeat: {
    id: 'kerajaan_doraemon_defeat',
    bpm: 84,
    totalSteps: 48,
    loop: false,
    echoWet: 0.36,
    channels: [
      { instrument: 'strings', pan: 0, gain: 0.26, notes: [[0, 57, 16, 70], [0, 60, 16, 64], [16, 55, 16, 68], [16, 59, 16, 62], [32, 53, 16, 64], [32, 57, 16, 58]] },
      { instrument: 'flute', pan: 0.15, gain: 0.28, notes: [[0, 76, 6, 78], [8, 74, 4, 72], [12, 72, 4, 70], [16, 71, 8, 68], [24, 69, 8, 64], [32, 69, 14, 60]] },
      { instrument: 'bass', pan: 0, gain: 0.24, notes: [[0, 45, 16, 78], [16, 43, 16, 72], [32, 40, 16, 68]] },
    ],
  },
};

export const SFX = {
  ranged: {
    label: 'Tembakan Gadget',
    sample: 'arrow_shot.mp3',
    layers: [
      { kind: 'tone', wave: 'triangle', fStart: 720, fEnd: 1280, dur: 0.18, gain: 0.3 },
      { kind: 'noise', filter: 'highpass', fStart: 2200, fEnd: 3400, q: 0.8, dur: 0.16, gain: 0.2 },
    ],
  },
  melee: {
    label: 'Benturan Pedang',
    sample: 'sword_clash.mp3',
    layers: [
      { kind: 'tone', wave: 'triangle', fStart: 520, fEnd: 260, dur: 0.18, gain: 0.32 },
      { kind: 'noise', filter: 'bandpass', fStart: 1800, fEnd: 900, q: 1.4, dur: 0.18, gain: 0.24 },
    ],
  },
  heavyArtillery: {
    label: 'Ledakan Meriam Udara',
    sample: 'explosion.mp3',
    layers: [
      { kind: 'tone', wave: 'sine', fStart: 88, fEnd: 32, dur: 0.65, gain: 0.45 },
      { kind: 'noise', filter: 'lowpass', fStart: 460, fEnd: 140, q: 0.8, dur: 0.85, gain: 0.42 },
    ],
  },
  directArtillery: {
    label: 'Meriam Langsung',
    sample: 'arrow_shot.mp3',
    layers: [
      { kind: 'tone', wave: 'square', fStart: 960, fEnd: 380, dur: 0.22, gain: 0.28 },
      { kind: 'noise', filter: 'bandpass', fStart: 1600, fEnd: 700, q: 1.1, dur: 0.24, gain: 0.26 },
    ],
  },
  horn: {
    label: 'Seruan Gadget',
    sample: 'horn_charge.mp3',
    layers: [
      { kind: 'tone', wave: 'sawtooth', fStart: 330, fEnd: 440, dur: 0.7, gain: 0.32 },
      { kind: 'tone', wave: 'triangle', fStart: 495, fEnd: 660, dur: 0.7, delay: 0.04, gain: 0.22 },
    ],
  },
  drum: {
    label: 'Gendang Doraemon',
    sample: 'war_drum.mp3',
    layers: [
      { kind: 'tone', wave: 'sine', fStart: 140, fEnd: 58, dur: 0.34, gain: 0.44 },
      { kind: 'noise', filter: 'lowpass', fStart: 320, fEnd: 120, q: 0.8, dur: 0.18, gain: 0.22 },
    ],
  },
  collapse: {
    label: 'Bangunan Runtuh',
    sample: 'collapse.mp3',
    layers: [
      { kind: 'tone', wave: 'sine', fStart: 110, fEnd: 34, dur: 0.85, gain: 0.42 },
      { kind: 'noise', filter: 'lowpass', fStart: 700, fEnd: 160, q: 0.8, dur: 0.9, gain: 0.42 },
    ],
  },
  click: {
    label: 'Klik UI',
    sample: 'select_unit.mp3',
    layers: [
      { kind: 'tone', wave: 'sine', fStart: 1180, fEnd: 1480, dur: 0.05, gain: 0.28 },
    ],
  },
};
