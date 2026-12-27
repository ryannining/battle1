type Note = [number, number, number, number];
type Channel = { instrument: string; pan: number; gain: number; notes: Note[] };
type Song = { bpm: number; totalSteps: number; loop: boolean; echoWet: number; channels: Channel[] };

const N = (step: number, midi: number, dur: number, vel = 88): Note => [step, midi, dur, vel];

function arp(start: number, count: number, gap: number, pattern: number[], dur: number, vel = 72): Note[] {
  const out: Note[] = [];
  for (let i = 0; i < count; i++) out.push(N(start + i * gap, pattern[i % pattern.length], dur, vel + (i % 3) * 5));
  return out;
}

function chords(positions: number[], voicings: number[][], dur: number, vel = 68): Note[] {
  const out: Note[] = [];
  positions.forEach((step, i) => {
    const v = voicings[i % voicings.length];
    for (const m of v) out.push(N(step, m, dur, vel));
  });
  return out;
}

function drums(steps: number[], notes: number[], dur = 2, vel = 90): Note[] {
  return steps.map((step, i) => N(step, notes[i % notes.length], dur, vel - (i % 4 === 0 ? 0 : 12) + (i % 3) * 4));
}

/** Gaya Sengoku: taiko perang, fue (flute) pentatonik, koto (plucked), strings & brass. */
export function buildAudio(): { music: Record<string, Song>; sfx: Record<string, any> } {
  const menu: Song = {
    bpm: 86, totalSteps: 64, loop: true, echoWet: 0.32,
    channels: [
      { instrument: 'flute', pan: -0.2, gain: 0.22, notes: [
        N(0, 62, 6, 88), N(6, 67, 4, 84), N(10, 69, 6, 92), N(16, 70, 4, 86), N(20, 69, 6, 90),
        N(26, 67, 6, 84), N(32, 63, 6, 82), N(38, 62, 10, 86), N(48, 67, 4, 84), N(52, 69, 4, 88), N(56, 74, 8, 92),
      ] },
      { instrument: 'plucked', pan: 0.3, gain: 0.18, notes: arp(0, 32, 2, [50, 57, 62, 57, 55, 62, 67, 62, 50, 57, 63, 57, 55, 62, 67, 70], 3, 72) },
      { instrument: 'strings', pan: -0.35, gain: 0.13, notes: chords([0, 16, 32, 48], [[50, 57, 62], [55, 62, 67], [50, 57, 63], [46, 53, 58]], 15, 62) },
      { instrument: 'bass', pan: 0, gain: 0.26, notes: [N(0, 38, 8, 78), N(8, 38, 8, 74), N(16, 43, 8, 78), N(24, 43, 8, 74), N(32, 41, 8, 76), N(40, 41, 8, 72), N(48, 46, 8, 76), N(56, 45, 8, 72)] },
      { instrument: 'taiko', pan: 0.1, gain: 0.26, notes: [N(0, 42, 2, 84), N(8, 40, 2, 66), N(16, 42, 2, 86), N(24, 40, 2, 68), N(32, 43, 2, 80), N(40, 40, 2, 64), N(48, 42, 2, 84), N(56, 40, 2, 66)] },
      { instrument: 'arp', pan: 0.5, gain: 0.1, notes: [N(4, 74, 2, 58), N(12, 79, 2, 60), N(20, 81, 2, 58), N(28, 79, 2, 56), N(36, 74, 2, 58), N(44, 79, 2, 60), N(52, 86, 2, 58), N(60, 81, 2, 56)] },
    ],
  };

  const battle: Song = {
    bpm: 138, totalSteps: 128, loop: true, echoWet: 0.2,
    channels: [
      { instrument: 'taiko', pan: 0.1, gain: 0.3, notes: drums(Array.from({ length: 32 }, (_, i) => i * 4), [42, 36, 42, 45, 42, 36, 45, 40], 2, 112) },
      { instrument: 'kick', pan: 0, gain: 0.22, notes: drums(Array.from({ length: 16 }, (_, i) => i * 8), [36, 36, 38, 36], 3, 106) },
      { instrument: 'snare', pan: 0.15, gain: 0.14, notes: drums(Array.from({ length: 16 }, (_, i) => i * 8 + 4), [40, 40, 43, 40], 2, 82) },
      { instrument: 'brass', pan: -0.2, gain: 0.18, notes: [50, 50, 53, 57, 55, 55, 57, 60, 53, 53, 55, 58, 52, 52, 55, 57].map((m, i) => N(i * 8, m, 6, 88)) },
      { instrument: 'flute', pan: 0.25, gain: 0.2, notes: Array.from({ length: 32 }, (_, i) => N(i * 4, [74, 76, 79, 76, 74, 72, 74, 76, 79, 81, 79, 76, 74, 72, 69, 72][i % 16], 3, i % 4 === 0 ? 100 : 90)) },
      { instrument: 'strings', pan: -0.35, gain: 0.13, notes: chords(Array.from({ length: 8 }, (_, i) => i * 16), [[50, 57, 62], [50, 57, 62], [55, 62, 67], [57, 64, 69]], 12, 72) },
      { instrument: 'bass', pan: 0, gain: 0.24, notes: Array.from({ length: 32 }, (_, i) => N(i * 4, [38, 38, 43, 38, 41, 41, 45, 43][i % 8], 3, 86)) },
      { instrument: 'arp', pan: 0.5, gain: 0.1, notes: arp(0, 64, 2, [74, 79, 81, 79, 86, 81, 79, 74], 2, 64) },
    ],
  };

  const victory: Song = {
    bpm: 102, totalSteps: 48, loop: false, echoWet: 0.25,
    channels: [
      { instrument: 'brass', pan: -0.15, gain: 0.2, notes: [N(0, 57, 6, 96), N(6, 62, 4, 96), N(10, 65, 8, 104), N(20, 69, 6, 100), N(26, 67, 4, 92), N(32, 69, 8, 104), N(40, 74, 8, 108)] },
      { instrument: 'flute', pan: 0.2, gain: 0.2, notes: [N(0, 69, 4, 92), N(4, 74, 4, 94), N(8, 76, 6, 96), N(16, 79, 6, 98), N(22, 76, 4, 92), N(26, 74, 4, 90), N(32, 76, 6, 96), N(38, 81, 8, 100)] },
      { instrument: 'plucked', pan: 0.3, gain: 0.16, notes: arp(0, 24, 2, [50, 57, 62, 66, 69, 66, 62, 57], 3, 78) },
      { instrument: 'strings', pan: -0.35, gain: 0.14, notes: chords([0, 16, 32], [[50, 57, 62], [55, 62, 67], [57, 64, 69]], 15, 74) },
      { instrument: 'taiko', pan: 0.1, gain: 0.24, notes: drums([0, 8, 16, 24, 32, 40, 44], [42, 40, 42, 40, 45, 42, 45], 2, 98) },
      { instrument: 'bass', pan: 0, gain: 0.22, notes: [N(0, 38, 8, 82), N(8, 38, 6, 78), N(16, 43, 8, 82), N(24, 43, 6, 78), N(32, 45, 8, 82), N(40, 45, 6, 78)] },
    ],
  };

  const defeat: Song = {
    bpm: 62, totalSteps: 48, loop: false, echoWet: 0.36,
    channels: [
      { instrument: 'flute', pan: -0.15, gain: 0.2, notes: [N(0, 69, 8, 78), N(8, 67, 6, 74), N(16, 65, 8, 76), N(26, 63, 6, 70), N(32, 62, 10, 74), N(42, 57, 6, 68)] },
      { instrument: 'strings', pan: -0.35, gain: 0.16, notes: chords([0, 16, 32], [[50, 57, 62], [46, 53, 58], [45, 52, 57]], 15, 62) },
      { instrument: 'pad', pan: 0.1, gain: 0.12, notes: [N(0, 38, 24, 60), N(24, 43, 24, 56)] },
      { instrument: 'bass', pan: 0, gain: 0.22, notes: [N(0, 38, 12, 70), N(12, 36, 12, 66), N(24, 34, 12, 68), N(36, 33, 12, 62)] },
      { instrument: 'taiko', pan: 0.1, gain: 0.2, notes: [N(0, 42, 2, 70), N(16, 40, 2, 62), N(32, 42, 2, 64), N(44, 40, 2, 54)] },
    ],
  };

  const sfx: Record<string, any> = {
    ranged: {
      label: 'Tembakan Tanegashima', layers: [
        { kind: 'noise', filter: 'highpass', fStart: 3200, fEnd: 620, q: 0.9, dur: 0.18, gain: 0.22 },
        { kind: 'noise', filter: 'bandpass', fStart: 1700, fEnd: 480, q: 1.8, dur: 0.13, gain: 0.16, delay: 0.01 },
        { kind: 'tone', wave: 'sawtooth', fStart: 230, fEnd: 68, dur: 0.16, gain: 0.12 },
      ],
    },
    melee: {
      label: 'Tebasan Katana', layers: [
        { kind: 'noise', filter: 'bandpass', fStart: 4300, fEnd: 850, q: 2.6, dur: 0.13, gain: 0.17 },
        { kind: 'tone', wave: 'sawtooth', fStart: 920, fEnd: 210, dur: 0.1, gain: 0.08 },
        { kind: 'noise', filter: 'highpass', fStart: 5200, fEnd: 1600, q: 1.1, dur: 0.07, gain: 0.08, delay: 0.04 },
      ],
    },
    heavyArtillery: {
      label: 'Ozutsu Berat', layers: [
        { kind: 'noise', filter: 'lowpass', fStart: 280, fEnd: 55, q: 0.8, dur: 0.62, gain: 0.3 },
        { kind: 'tone', wave: 'sine', fStart: 92, fEnd: 30, dur: 0.56, gain: 0.27 },
        { kind: 'noise', filter: 'bandpass', fStart: 760, fEnd: 170, q: 1.2, dur: 0.3, gain: 0.16, delay: 0.05 },
        { kind: 'tone', wave: 'triangle', fStart: 60, fEnd: 24, dur: 0.45, gain: 0.12, delay: 0.08 },
      ],
    },
    directArtillery: {
      label: 'Meriam Lurus', layers: [
        { kind: 'noise', filter: 'lowpass', fStart: 1900, fEnd: 210, q: 1.0, dur: 0.33, gain: 0.26 },
        { kind: 'tone', wave: 'sawtooth', fStart: 165, fEnd: 44, dur: 0.29, gain: 0.21 },
        { kind: 'noise', filter: 'highpass', fStart: 3300, fEnd: 900, q: 0.9, dur: 0.09, gain: 0.12 },
      ],
    },
    horn: {
      label: 'Horagai Perang', layers: [
        { kind: 'tone', wave: 'sawtooth', fStart: 220, fEnd: 294, dur: 0.52, gain: 0.16, delay: 0.08 },
        { kind: 'tone', wave: 'square', fStart: 220, fEnd: 294, dur: 0.5, gain: 0.08, delay: 0.1 },
        { kind: 'tone', wave: 'sine', fStart: 440, fEnd: 588, dur: 0.46, gain: 0.06, delay: 0.12 },
      ],
    },
    drum: {
      label: 'Taiko', layers: [
        { kind: 'tone', wave: 'sine', fStart: 142, fEnd: 54, dur: 0.36, gain: 0.28 },
        { kind: 'noise', filter: 'lowpass', fStart: 520, fEnd: 120, q: 0.8, dur: 0.16, gain: 0.14 },
        { kind: 'tone', wave: 'triangle', fStart: 88, fEnd: 46, dur: 0.42, gain: 0.14, delay: 0.02 },
      ],
    },
    collapse: {
      label: 'Runtuhnya Benteng', layers: [
        { kind: 'noise', filter: 'lowpass', fStart: 920, fEnd: 85, q: 0.8, dur: 0.72, gain: 0.28 },
        { kind: 'noise', filter: 'bandpass', fStart: 1450, fEnd: 190, q: 1.2, dur: 0.5, gain: 0.18, delay: 0.08 },
        { kind: 'tone', wave: 'sawtooth', fStart: 82, fEnd: 34, dur: 0.6, gain: 0.14, delay: 0.04 },
      ],
    },
    click: {
      label: 'Ketukan Kayu', layers: [
        { kind: 'tone', wave: 'triangle', fStart: 920, fEnd: 410, dur: 0.06, gain: 0.1 },
        { kind: 'noise', filter: 'highpass', fStart: 2500, fEnd: 850, q: 0.8, dur: 0.03, gain: 0.05 },
      ],
    },
  };

  return { music: { menu, battle, victory, defeat }, sfx };
}
