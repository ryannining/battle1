/** Kerajaan Samurai — SNES MIDI music (4 slots) & Web Audio SFX (8 slots). */

type Note = [number, number, number, number]; // [step, midi, dur16, vel]

/** Repeat a list of [step, midi, dur, vel] across `bars` bars of `barSteps`. */
function repeat(pattern: Note[], barSteps: number, bars: number, transpose: number[] = [0]): Note[] {
  const out: Note[] = [];
  for (let b = 0; b < bars; b++) {
    const tr = transpose[b % transpose.length] ?? 0;
    for (const [s, n, d, v] of pattern) out.push([s + b * barSteps, n + tr, d, v]);
  }
  return out;
}

/** D minor pentatonic palette (D F G A C) -> Japanese feel. */
const PENT = [62, 65, 67, 69, 72]; // D4 F4 G4 A4 C5

export function buildMusic(): Record<string, any> {
  // ---- MENU: calm shamisen + shakuhachi-like flute, 96 BPM, 6 bars (96 steps) ----
  const menuFlute: Note[] = [
    [0, 74, 6, 78], [8, 72, 4, 70], [12, 69, 6, 72], [20, 67, 4, 66],
    [24, 69, 8, 76], [34, 72, 4, 68], [40, 74, 8, 80], [50, 72, 4, 70],
    [56, 69, 6, 74], [64, 67, 6, 68], [72, 65, 6, 70], [80, 62, 12, 72],
  ];
  const menuKoto: Note[] = repeat([
    [0, 62, 2, 70], [4, 69, 2, 64], [8, 74, 2, 70], [12, 72, 2, 62],
    [16, 65, 2, 68], [20, 72, 2, 62], [24, 67, 2, 70], [28, 74, 2, 64],
  ], 16, 6);
  const menuBass: Note[] = repeat([
    [0, 38, 4, 80], [8, 45, 4, 70], [16, 43, 4, 74], [24, 45, 4, 70],
  ], 16, 6);
  const menuPad: Note[] = repeat([
    [0, 50, 16, 62], [0, 57, 16, 56], [0, 62, 16, 52],
  ], 16, 6);
  const menuDrum: Note[] = repeat([[0, 36, 2, 78], [8, 36, 2, 66], [12, 38, 2, 54]], 16, 6);

  // ---- BATTLE: war taiko, driving koto arp, brass stabs, 132 BPM, 8 bars (128 steps) ----
  const battleTaiko: Note[] = repeat([
    [0, 36, 2, 108], [3, 36, 1, 72], [6, 36, 2, 96], [8, 38, 2, 84],
    [10, 36, 2, 98], [12, 36, 1, 80], [14, 36, 1, 88], [15, 36, 1, 76],
  ], 16, 8);
  const battleBass: Note[] = repeat([
    [0, 38, 2, 100], [2, 38, 1, 78], [4, 38, 2, 92], [6, 45, 2, 86],
    [8, 38, 2, 98], [10, 38, 1, 76], [12, 43, 2, 90], [14, 45, 2, 84],
  ], 16, 8, [0, 0, 3, 0, 0, 0, 5, 0]);
  const battleKoto: Note[] = repeat([
    [0, 74, 1, 86], [2, 77, 1, 76], [4, 79, 1, 84], [6, 81, 1, 78],
    [8, 79, 1, 82], [10, 77, 1, 74], [12, 74, 1, 84], [14, 72, 1, 76],
  ], 16, 8, [0, 0, 3, 5, 0, 0, 7, 5]);
  const battleBrass: Note[] = repeat([
    [0, 50, 4, 92], [0, 57, 4, 88], [0, 62, 4, 90], [8, 48, 4, 88], [8, 55, 4, 84], [8, 60, 4, 86],
  ], 16, 8, [0, 0, 3, 3, 0, 0, 5, 5]);
  const battleStrings: Note[] = repeat([
    [0, 62, 16, 72], [0, 65, 16, 66], [0, 69, 16, 68],
  ], 16, 8, [0, 0, 3, 3, 0, 0, 5, 5]);
  const battleLead: Note[] = [
    [0, 74, 3, 92], [4, 72, 2, 82], [6, 69, 2, 84], [8, 74, 4, 94],
    [14, 77, 2, 86], [16, 79, 4, 96], [22, 77, 2, 84], [24, 74, 6, 92],
    [32, 72, 3, 88], [36, 69, 2, 80], [38, 67, 2, 82], [40, 69, 4, 90],
    [46, 72, 2, 84], [48, 74, 8, 95], [60, 72, 4, 85],
    [64, 74, 3, 92], [68, 77, 2, 84], [70, 79, 2, 86], [72, 81, 4, 96],
    [78, 79, 2, 86], [80, 77, 4, 92], [88, 74, 4, 88], [96, 72, 8, 90],
    [108, 74, 4, 88], [112, 69, 4, 86], [116, 74, 8, 94],
  ];

  // ---- VICTORY: brass fanfare + taiko, 104 BPM, 3 bars (48 steps) ----
  const victoryBrass: Note[] = [
    [0, 62, 3, 104], [4, 62, 2, 92], [6, 65, 2, 96], [8, 69, 4, 108], [12, 67, 2, 94], [14, 69, 2, 98],
    [16, 72, 8, 112], [24, 74, 4, 106], [28, 72, 4, 100],
    [32, 70, 3, 98], [36, 73, 2, 100], [38, 76, 2, 104], [40, 74, 8, 98],
  ];
  const victoryTaiko: Note[] = repeat([[0, 36, 2, 100], [8, 36, 2, 84], [12, 38, 2, 80]], 16, 3);
  const victoryKoto: Note[] = repeat([[0, 74, 1, 86], [3, 77, 1, 80], [6, 81, 1, 84], [10, 79, 1, 78], [14, 77, 1, 80]], 16, 3);
  const victoryFlute: Note[] = [[0, 86, 6, 82], [8, 84, 4, 78], [16, 81, 6, 80], [24, 84, 6, 78], [32, 86, 4, 84], [38, 84, 4, 78], [44, 86, 4, 82]];

  // ---- DEFEAT: slow mournful flute + lower strings, 72 BPM, 3 bars (48 steps) ----
  const defeatFlute: Note[] = [
    [0, 74, 6, 72], [8, 72, 4, 66], [12, 69, 6, 68], [20, 67, 4, 62],
    [24, 65, 8, 66], [34, 62, 6, 60], [40, 60, 8, 56],
  ];
  const defeatStrings: Note[] = repeat([[0, 50, 16, 64], [0, 57, 16, 58], [0, 62, 16, 54]], 16, 3, [0, -3, -5]);
  const defeatTaiko: Note[] = [[0, 36, 2, 72], [16, 36, 2, 62], [32, 36, 2, 56]];

  return {
    menu: {
      id: 'kerajaan_samurai_menu', bpm: 96, totalSteps: 96, loop: true, echoWet: 0.34,
      channels: [
        { instrument: 'flute', pan: 0.15, gain: 0.3, notes: menuFlute },
        { instrument: 'plucked', pan: -0.3, gain: 0.26, notes: menuKoto },
        { instrument: 'bass', pan: 0, gain: 0.28, notes: menuBass },
        { instrument: 'pad', pan: 0, gain: 0.16, notes: menuPad },
        { instrument: 'taiko', pan: -0.1, gain: 0.24, notes: menuDrum },
      ],
    },
    battle: {
      id: 'kerajaan_samurai_battle', bpm: 132, totalSteps: 128, loop: true, echoWet: 0.26,
      channels: [
        { instrument: 'taiko', pan: 0, gain: 0.4, notes: battleTaiko },
        { instrument: 'bass', pan: -0.05, gain: 0.32, notes: battleBass },
        { instrument: 'plucked', pan: 0.35, gain: 0.24, notes: battleKoto },
        { instrument: 'brass', pan: -0.25, gain: 0.24, notes: battleBrass },
        { instrument: 'strings', pan: 0.2, gain: 0.16, notes: battleStrings },
        { instrument: 'lead', pan: 0.1, gain: 0.26, notes: battleLead },
        { instrument: 'flute', pan: -0.3, gain: 0.16, notes: [[16, 86, 4, 74], [48, 84, 4, 72], [80, 81, 4, 72], [112, 84, 4, 74]] },
      ],
    },
    victory: {
      id: 'kerajaan_samurai_victory', bpm: 104, totalSteps: 48, loop: false, echoWet: 0.3,
      channels: [
        { instrument: 'brass', pan: 0, gain: 0.34, notes: victoryBrass },
        { instrument: 'taiko', pan: 0, gain: 0.34, notes: victoryTaiko },
        { instrument: 'plucked', pan: 0.3, gain: 0.24, notes: victoryKoto },
        { instrument: 'flute', pan: -0.25, gain: 0.26, notes: victoryFlute },
      ],
    },
    defeat: {
      id: 'kerajaan_samurai_defeat', bpm: 72, totalSteps: 48, loop: false, echoWet: 0.38,
      channels: [
        { instrument: 'flute', pan: 0.1, gain: 0.32, notes: defeatFlute },
        { instrument: 'strings', pan: 0, gain: 0.22, notes: defeatStrings },
        { instrument: 'taiko', pan: 0, gain: 0.24, notes: defeatTaiko },
      ],
    },
  };
}

export function buildSfx(): Record<string, any> {
  return {
    ranged: {
      label: 'Panah Yumi',
      sample: 'arrow_shot.mp3',
      layers: [
        { kind: 'tone', wave: 'triangle', fStart: 420, fEnd: 130, dur: 0.14, gain: 0.3 },
        { kind: 'noise', filter: 'bandpass', fStart: 2600, fEnd: 900, q: 1.2, dur: 0.22, delay: 0.02, gain: 0.28 },
        { kind: 'tone', wave: 'sine', fStart: 980, fEnd: 600, dur: 0.06, gain: 0.12 },
      ],
    },
    melee: {
      label: 'Benturan Pedang',
      sample: 'sword_clash.mp3',
      layers: [
        { kind: 'noise', filter: 'highpass', fStart: 3200, fEnd: 1400, q: 2.0, dur: 0.18, gain: 0.36 },
        { kind: 'tone', wave: 'square', fStart: 2100, fEnd: 1500, dur: 0.16, gain: 0.16 },
        { kind: 'tone', wave: 'triangle', fStart: 760, fEnd: 480, dur: 0.2, delay: 0.02, gain: 0.2 },
        { kind: 'noise', filter: 'bandpass', fStart: 900, fEnd: 300, q: 0.8, dur: 0.09, gain: 0.2 },
      ],
    },
    heavyArtillery: {
      label: 'Meriam Berat',
      sample: 'explosion.mp3',
      layers: [
        { kind: 'tone', wave: 'sine', fStart: 120, fEnd: 32, dur: 0.9, gain: 0.55 },
        { kind: 'noise', filter: 'lowpass', fStart: 600, fEnd: 90, q: 0.7, dur: 1.0, gain: 0.5 },
        { kind: 'noise', filter: 'bandpass', fStart: 1800, fEnd: 500, q: 0.9, dur: 0.35, gain: 0.25 },
        { kind: 'tone', wave: 'sawtooth', fStart: 90, fEnd: 40, dur: 0.5, delay: 0.05, gain: 0.2 },
      ],
    },
    directArtillery: {
      label: 'Meriam Lurus',
      sample: 'arrow_shot.mp3',
      layers: [
        { kind: 'tone', wave: 'square', fStart: 180, fEnd: 45, dur: 0.45, gain: 0.42 },
        { kind: 'noise', filter: 'lowpass', fStart: 2200, fEnd: 160, q: 0.8, dur: 0.55, gain: 0.46 },
        { kind: 'noise', filter: 'highpass', fStart: 4000, fEnd: 1200, q: 1.0, dur: 0.12, gain: 0.22 },
      ],
    },
    horn: {
      label: 'Hora Perang',
      sample: 'war_horn.mp3',
      layers: [
        { kind: 'tone', wave: 'sawtooth', fStart: 196, fEnd: 220, dur: 1.2, gain: 0.3 },
        { kind: 'tone', wave: 'triangle', fStart: 98, fEnd: 110, dur: 1.2, gain: 0.22 },
        { kind: 'tone', wave: 'sine', fStart: 294, fEnd: 330, dur: 1.1, delay: 0.08, gain: 0.14 },
        { kind: 'noise', filter: 'bandpass', fStart: 700, fEnd: 500, q: 1.1, dur: 1.0, gain: 0.08 },
      ],
    },
    drum: {
      label: 'Taiko',
      sample: 'war_drum.mp3',
      layers: [
        { kind: 'tone', wave: 'sine', fStart: 130, fEnd: 46, dur: 0.55, gain: 0.5 },
        { kind: 'tone', wave: 'triangle', fStart: 90, fEnd: 40, dur: 0.4, gain: 0.28 },
        { kind: 'noise', filter: 'lowpass', fStart: 900, fEnd: 180, q: 0.8, dur: 0.16, gain: 0.22 },
      ],
    },
    collapse: {
      label: 'Runtuh',
      sample: 'collapse.mp3',
      layers: [
        { kind: 'noise', filter: 'lowpass', fStart: 500, fEnd: 60, q: 0.6, dur: 1.1, gain: 0.5 },
        { kind: 'tone', wave: 'sine', fStart: 80, fEnd: 28, dur: 0.9, gain: 0.4 },
        { kind: 'noise', filter: 'bandpass', fStart: 1600, fEnd: 400, q: 0.7, dur: 0.6, delay: 0.1, gain: 0.2 },
      ],
    },
    click: {
      label: 'Klik UI',
      sample: 'ui_click.mp3',
      layers: [
        { kind: 'tone', wave: 'square', fStart: 880, fEnd: 1320, dur: 0.045, gain: 0.18 },
        { kind: 'tone', wave: 'sine', fStart: 1760, fEnd: 1760, dur: 0.03, delay: 0.015, gain: 0.1 },
      ],
    },
  };
}
