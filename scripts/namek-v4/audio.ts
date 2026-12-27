/**
 * Kerajaan Namek — paket audio tema (4 lagu music + 8 sfx).
 * Musik: mistis Namek — flute, pad, plucked, drum; battle = taiko + brass + strings.
 */
type Note = [number, number, number, number];
interface Channel { instrument: string; pan?: number; gain?: number; notes: Note[] }
interface Song { bpm: number; totalSteps: number; loop: boolean; echoWet: number; channels: Channel[] }

const rep = (start: number, step: number, count: number, pitch: (i: number) => number | null, dur: number, vel = 96): Note[] => {
  const out: Note[] = [];
  for (let i = 0; i < count; i++) {
    const p = pitch(i);
    if (p !== null) out.push([start + i * step, p, dur, vel]);
  }
  return out;
};
const scale = (root: number, intervals: number[]) => (deg: number) => root + intervals[((deg % intervals.length) + intervals.length) % intervals.length] + 12 * Math.floor(deg / intervals.length);

// D minor-ish pentatonic (D F G A C) for Namek mystic colour
const NAMEK = scale(62, [0, 3, 5, 7, 10]);
// E minor (battle)
const EM = scale(52, [0, 2, 3, 5, 7, 8, 10]);

function menu(): Song {
  return {
    bpm: 96, totalSteps: 64, loop: true, echoWet: 0.32,
    channels: [
      { instrument: 'pad', pan: 0, gain: 0.16, notes: [
        [0, 50, 16, 72], [0, 57, 16, 66], [16, 53, 16, 70], [16, 60, 16, 64], [32, 55, 16, 72], [32, 62, 16, 66], [48, 57, 16, 70], [48, 64, 16, 64],
      ] },
      { instrument: 'flute', pan: -0.18, gain: 0.24, notes: [
        [0, NAMEK(0), 4, 92], [4, NAMEK(2), 2, 84], [6, NAMEK(3), 4, 88], [10, NAMEK(4), 4, 94], [14, NAMEK(3), 2, 86],
        [16, NAMEK(2), 4, 90], [20, NAMEK(1), 4, 84], [24, NAMEK(0), 6, 92],
        [32, NAMEK(2), 4, 92], [36, NAMEK(4), 4, 96], [40, NAMEK(5), 4, 98], [44, NAMEK(4), 4, 90],
        [48, NAMEK(3), 4, 92], [52, NAMEK(2), 4, 86], [56, NAMEK(1), 6, 88],
      ] },
      { instrument: 'plucked', pan: 0.28, gain: 0.16, notes: [
        ...rep(0, 4, 16, (i) => NAMEK([0, 2, 4, 3, 0, 2, 4, 2][i % 8]), 3, 78),
      ] },
      { instrument: 'arp', pan: -0.32, gain: 0.10, notes: [
        ...rep(8, 2, 24, (i) => NAMEK([0, 2, 4, 5, 4, 2][i % 6] + (i % 12 >= 6 ? 5 : 0)), 1, 64),
      ] },
      { instrument: 'bass', pan: 0, gain: 0.20, notes: [
        [0, 38, 8, 84], [16, 41, 8, 82], [32, 43, 8, 86], [48, 45, 8, 82],
      ] },
      { instrument: 'taiko', pan: 0, gain: 0.18, notes: [
        [0, 40, 2, 74], [16, 40, 2, 66], [32, 40, 2, 74], [48, 40, 2, 70], [56, 43, 2, 62],
      ] },
    ],
  };
}

function battle(): Song {
  return {
    bpm: 132, totalSteps: 128, loop: true, echoWet: 0.16,
    channels: [
      { instrument: 'taiko', pan: 0, gain: 0.26, notes: [
        ...rep(0, 4, 32, (i) => (i % 8 === 0 ? 43 : i % 8 === 4 ? 38 : i % 2 === 1 ? 40 : null), 2, 104),
        [60, 45, 2, 110], [62, 45, 2, 96], [116, 45, 2, 108], [118, 45, 2, 112],
      ] },
      { instrument: 'kick', pan: 0, gain: 0.24, notes: rep(0, 4, 32, () => 36, 2, 104) },
      { instrument: 'snare', pan: 0, gain: 0.16, notes: [
        ...rep(4, 8, 16, () => 48, 2, 96), ...rep(2, 4, 32, (i) => (i % 2 ? 52 : null), 1, 56),
      ] },
      { instrument: 'bass', pan: 0, gain: 0.22, notes: [
        ...rep(0, 2, 64, (i) => EM(([0, 0, 2, 0, 4, 0, 2, 0][i % 8]) + (i % 32 >= 16 ? -3 : 0)) - 24, 2, 98),
      ] },
      { instrument: 'strings', pan: -0.25, gain: 0.15, notes: [
        ...rep(0, 4, 32, (i) => EM(([0, 2, 4, 7][i % 4]) + 12), 4, 84),
      ] },
      { instrument: 'brass', pan: 0.22, gain: 0.15, notes: [
        [0, EM(0), 6, 96], [8, EM(4), 6, 92], [16, EM(2), 6, 96], [24, EM(4), 4, 90],
        [32, EM(0), 6, 98], [40, EM(5), 6, 94], [48, EM(4), 6, 96], [56, EM(2), 4, 88],
        [64, EM(0) + 12, 6, 100], [72, EM(4) + 12, 6, 94], [80, EM(2) + 12, 6, 96], [88, EM(4) + 12, 4, 90],
        [96, EM(0), 6, 98], [104, EM(3), 6, 94], [112, EM(4), 6, 98], [120, EM(2), 4, 92],
      ] },
      { instrument: 'flute', pan: 0.1, gain: 0.14, notes: [
        [16, EM(4) + 12, 4, 88], [20, EM(5) + 12, 4, 90], [24, EM(4) + 12, 4, 86], [28, EM(2) + 12, 4, 84],
        [80, EM(4) + 12, 4, 88], [84, EM(7) + 12, 4, 92], [88, EM(5) + 12, 4, 88], [92, EM(4) + 12, 4, 84],
      ] },
      { instrument: 'arp', pan: 0.32, gain: 0.10, notes: rep(0, 1, 64, (i) => EM([0, 2, 4, 2][i % 4] + (i % 8 >= 4 ? 5 : 0)), 1, 62) },
    ],
  };
}

function victory(): Song {
  return {
    bpm: 112, totalSteps: 48, loop: false, echoWet: 0.24,
    channels: [
      { instrument: 'brass', pan: 0.1, gain: 0.22, notes: [
        [0, 62, 4, 100], [4, 65, 2, 96], [6, 67, 2, 98], [8, 69, 6, 104], [16, 67, 4, 100], [20, 69, 4, 102], [24, 72, 8, 108], [32, 69, 4, 96], [36, 72, 4, 100], [40, 74, 6, 110],
      ] },
      { instrument: 'strings', pan: -0.2, gain: 0.16, notes: [
        [0, 50, 16, 84], [0, 57, 16, 80], [16, 55, 16, 84], [16, 62, 16, 80], [32, 57, 16, 86], [32, 64, 16, 82],
      ] },
      { instrument: 'flute', pan: 0.25, gain: 0.18, notes: [
        [8, 74, 4, 92], [12, 72, 4, 90], [16, 69, 6, 94], [24, 74, 6, 100], [32, 76, 4, 98], [36, 74, 4, 96], [40, 79, 6, 106],
      ] },
      { instrument: 'taiko', pan: 0, gain: 0.20, notes: [
        [0, 43, 4, 100], [8, 40, 2, 84], [12, 43, 4, 96], [16, 43, 4, 100], [24, 40, 2, 86], [28, 43, 4, 98], [32, 43, 4, 104], [40, 45, 4, 110],
      ] },
      { instrument: 'bass', pan: 0, gain: 0.20, notes: [[0, 38, 8, 92], [8, 43, 8, 90], [16, 41, 8, 92], [24, 43, 8, 90], [32, 45, 8, 94], [40, 50, 8, 98]] },
    ],
  };
}

function defeat(): Song {
  return {
    bpm: 76, totalSteps: 48, loop: false, echoWet: 0.34,
    channels: [
      { instrument: 'pad', pan: 0, gain: 0.18, notes: [[0, 50, 16, 76], [0, 57, 16, 70], [16, 46, 16, 74], [16, 53, 16, 68], [32, 45, 16, 70], [32, 52, 16, 64]] },
      { instrument: 'flute', pan: -0.15, gain: 0.22, notes: [
        [0, 69, 4, 88], [4, 67, 4, 84], [8, 65, 4, 80], [12, 62, 4, 76], [16, 65, 4, 82], [20, 64, 4, 78], [24, 62, 6, 76], [32, 60, 6, 72], [40, 57, 8, 68],
      ] },
      { instrument: 'strings', pan: 0.2, gain: 0.15, notes: [[8, 62, 8, 76], [16, 60, 8, 74], [24, 58, 8, 72], [32, 57, 8, 70], [40, 55, 8, 66]] },
      { instrument: 'taiko', pan: 0, gain: 0.16, notes: [[0, 40, 4, 78], [12, 40, 2, 64], [24, 38, 4, 70], [40, 36, 4, 62]] },
      { instrument: 'bass', pan: 0, gain: 0.18, notes: [[0, 38, 12, 78], [16, 34, 12, 74], [32, 33, 16, 70]] },
    ],
  };
}

const tone = (wave: string, fStart: number, fEnd: number, dur: number, gain: number, delay = 0) => ({ kind: 'tone', wave, fStart, fEnd, dur, gain, ...(delay ? { delay } : {}) });
const noise = (filter: string, fStart: number, fEnd: number, q: number, dur: number, gain: number, delay = 0) => ({ kind: 'noise', filter, fStart, fEnd, q, dur, gain, ...(delay ? { delay } : {}) });

export function buildAudio(): { music: Record<string, Song>; sfx: Record<string, any> } {
  const music = {
    menu: menu(),
    battle: battle(),
    victory: victory(),
    defeat: defeat(),
  };
  const sfx: Record<string, any> = {
    ranged: {
      label: 'Ki bolt namek',
      layers: [
        tone('sawtooth', 1250, 320, 0.12, 0.10),
        tone('sine', 760, 180, 0.18, 0.08, 0.02),
        noise('bandpass', 3200, 1100, 3.0, 0.10, 0.07),
      ],
    },
    melee: {
      label: 'Tebasan ki',
      layers: [
        noise('highpass', 2400, 900, 1.4, 0.08, 0.10),
        tone('triangle', 420, 130, 0.12, 0.14),
        tone('square', 210, 90, 0.16, 0.07, 0.02),
      ],
    },
    heavyArtillery: {
      label: 'Meriam energi berat',
      layers: [
        tone('sine', 150, 40, 0.55, 0.32),
        tone('sawtooth', 90, 32, 0.45, 0.16, 0.02),
        noise('lowpass', 900, 180, 0.9, 0.5, 0.26),
        noise('bandpass', 1800, 400, 2.2, 0.28, 0.12, 0.04),
      ],
    },
    directArtillery: {
      label: 'Tombakan lance energi',
      layers: [
        tone('sawtooth', 1700, 220, 0.16, 0.16),
        tone('sine', 260, 70, 0.3, 0.20, 0.02),
        noise('bandpass', 2800, 700, 2.0, 0.18, 0.12),
        noise('lowpass', 700, 150, 0.8, 0.42, 0.16, 0.06),
      ],
    },
    horn: {
      label: 'Tanduk perang namek',
      layers: [
        tone('sawtooth', 180, 230, 0.55, 0.20),
        tone('triangle', 270, 340, 0.5, 0.12, 0.03),
        tone('sine', 90, 112, 0.6, 0.14, 0.04),
      ],
    },
    drum: {
      label: 'Genderang taiko',
      layers: [
        tone('sine', 120, 48, 0.28, 0.30),
        noise('lowpass', 500, 120, 0.8, 0.18, 0.16),
        tone('triangle', 190, 70, 0.12, 0.10, 0.01),
      ],
    },
    collapse: {
      label: 'Runtuhnya bangunan',
      layers: [
        noise('lowpass', 1200, 160, 0.8, 0.9, 0.28),
        noise('bandpass', 600, 90, 1.2, 0.7, 0.16, 0.12),
        tone('sine', 80, 30, 0.8, 0.20, 0.05),
        tone('triangle', 140, 40, 0.5, 0.10, 0.22),
      ],
    },
    click: {
      label: 'Klik kristal namek',
      layers: [
        tone('sine', 1800, 2400, 0.05, 0.10),
        tone('triangle', 1200, 1600, 0.06, 0.06, 0.02),
        noise('highpass', 5000, 3200, 1.2, 0.04, 0.04),
      ],
    },
  };
  return { music, sfx };
}
