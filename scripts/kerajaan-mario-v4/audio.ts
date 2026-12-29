/**
 * Kerajaan Mario — audio pack (4 music slots + 8 sfx slots).
 * Bright, bouncy cartoon-kingdom music: brass/lead/plucked + taiko drums.
 */

type Note = [number, number, number, number];
interface Ch { instrument: string; pan: number; gain: number; notes: Note[] }

function rep(notes: Note[], shiftSteps: number, shiftNote: number, times: number): Note[] {
  const out: Note[] = [];
  for (let k = 0; k < times; k++) {
    for (const [s, n, d, v] of notes) out.push([s + k * shiftSteps, n + shiftNote, d, v]);
  }
  return out;
}

function ch(instrument: string, pan: number, gain: number, notes: Note[]): Ch {
  return { instrument, pan, gain, notes };
}

// melody fragments
const menuLead: Note[] = [
  [0, 76, 2, 96], [2, 79, 2, 92], [4, 84, 4, 100], [8, 83, 2, 90], [10, 79, 2, 88], [12, 76, 4, 92],
  [16, 72, 2, 92], [18, 76, 2, 94], [20, 79, 4, 100], [24, 81, 2, 96], [26, 79, 2, 90], [28, 76, 4, 92],
  [32, 74, 2, 88], [34, 77, 2, 92], [36, 81, 4, 98], [40, 79, 2, 90], [42, 76, 2, 88], [44, 72, 4, 92],
  [48, 76, 2, 92], [50, 79, 2, 94], [52, 84, 4, 100], [56, 86, 2, 98], [58, 84, 2, 94], [60, 79, 4, 92],
];
const menuBass: Note[] = [
  [0, 48, 4, 88], [4, 55, 4, 78], [8, 50, 4, 86], [12, 55, 4, 78], [16, 52, 4, 86], [20, 55, 4, 78],
  [24, 45, 4, 86], [28, 52, 4, 78], [32, 43, 4, 86], [36, 50, 4, 78], [40, 48, 4, 86], [44, 55, 4, 78],
  [48, 48, 4, 88], [52, 50, 4, 80], [56, 52, 4, 86], [60, 55, 4, 82],
];
const menuArp: Note[] = rep([
  [0, 72, 1, 72], [2, 76, 1, 68], [4, 79, 1, 70], [6, 84, 1, 72],
  [8, 74, 1, 70], [10, 77, 1, 68], [12, 81, 1, 70], [14, 77, 1, 66],
], 16, 0, 4);

const battleLead: Note[] = [
  [0, 76, 2, 108], [2, 76, 1, 92], [3, 79, 1, 96], [4, 84, 3, 110], [7, 81, 1, 94], [8, 79, 2, 100], [10, 76, 2, 96],
  [12, 74, 2, 96], [14, 76, 2, 98], [16, 72, 2, 104], [18, 74, 1, 92], [19, 76, 1, 94], [20, 79, 3, 108], [23, 76, 1, 92],
  [24, 77, 2, 100], [26, 81, 2, 102], [28, 79, 2, 98], [30, 76, 2, 96],
  [32, 76, 2, 108], [34, 79, 1, 94], [35, 81, 1, 96], [36, 84, 2, 110], [38, 86, 2, 108], [40, 84, 2, 102], [42, 81, 2, 98],
  [44, 79, 2, 100], [46, 76, 2, 96], [48, 74, 2, 98], [50, 77, 2, 100], [52, 81, 2, 104], [54, 79, 2, 98],
  [56, 76, 4, 104], [60, 72, 2, 94], [62, 76, 2, 96],
];
const battleLead2: Note[] = rep(battleLead, 64, 0, 1).map(([s, n, d, v]) => [s + 64, n, d, v] as Note).filter(([s]) => s < 96);
const battleBass: Note[] = rep([
  [0, 48, 2, 100], [2, 48, 2, 88], [4, 55, 2, 96], [6, 48, 2, 88],
  [8, 45, 2, 100], [10, 45, 2, 88], [12, 52, 2, 96], [14, 45, 2, 88],
], 16, 0, 6);
const battleStrings: Note[] = rep([
  [0, 60, 8, 70], [0, 64, 8, 68], [0, 67, 8, 70],
  [16, 57, 8, 70], [16, 60, 8, 68], [16, 64, 8, 70],
], 32, 0, 3).filter(([s]) => s < 96);
const battleArp: Note[] = rep([
  [0, 72, 1, 76], [2, 76, 1, 72], [4, 79, 1, 74], [6, 84, 1, 76],
], 8, 0, 12).filter(([s]) => s < 96);

const victoryLead: Note[] = [
  [0, 72, 2, 104], [2, 76, 2, 104], [4, 79, 2, 108], [6, 84, 4, 114], [10, 79, 2, 100], [12, 84, 4, 114],
  [16, 83, 2, 104], [18, 86, 2, 106], [20, 84, 4, 112], [24, 88, 4, 116], [28, 84, 2, 104], [30, 88, 6, 118],
];
const victoryChords: Note[] = rep([
  [0, 60, 8, 74], [0, 64, 8, 72], [0, 67, 8, 74],
  [16, 62, 8, 74], [16, 65, 8, 72], [16, 69, 8, 74],
], 16, 0, 2).filter(([s]) => s < 36);

const defeatLead: Note[] = [
  [0, 76, 4, 88], [4, 74, 4, 86], [8, 72, 4, 84], [12, 69, 4, 82],
  [16, 67, 4, 80], [20, 65, 4, 78], [24, 64, 4, 76], [28, 60, 8, 74],
];
const defeatPad: Note[] = rep([
  [0, 48, 8, 62], [0, 52, 8, 60], [0, 55, 8, 62],
  [16, 44, 8, 62], [16, 48, 8, 60], [16, 51, 8, 62],
], 16, 0, 2).filter(([s]) => s < 36);

export function buildMusic(themeId: string): Record<string, any> {
  return {
    menu: {
      id: `${themeId}_menu`, bpm: 104, totalSteps: 64, loop: true, echoWet: 0.24,
      channels: [
        ch('lead', -0.1, 0.24, menuLead),
        ch('flute', 0.15, 0.16, menuLead.map(([s, n, d, v]) => [s, n + 12, d, Math.round(v * 0.6)] as Note)),
        ch('bass', 0, 0.26, menuBass),
        ch('plucked', 0.22, 0.18, menuArp),
        ch('pad', -0.2, 0.12, rep([[0, 60, 8, 70], [0, 64, 8, 68], [0, 67, 8, 70], [16, 62, 8, 70], [16, 65, 8, 68], [16, 69, 8, 70]], 32, 0, 2)),
      ],
    },
    battle: {
      id: `${themeId}_battle`, bpm: 138, totalSteps: 96, loop: true, echoWet: 0.18,
      channels: [
        ch('brass', -0.05, 0.24, battleLead),
        ch('lead', 0.12, 0.16, battleLead2),
        ch('strings', -0.2, 0.14, battleStrings),
        ch('bass', 0, 0.26, battleBass),
        ch('arp', 0.25, 0.14, battleArp),
        ch('kick', 0, 0.3, rep([[0, 36, 2, 110], [4, 36, 2, 100], [8, 36, 2, 110], [12, 36, 2, 100]], 16, 0, 6)),
        ch('snare', 0.05, 0.22, rep([[4, 42, 1, 100], [12, 42, 1, 100]], 16, 0, 6)),
        ch('taiko', -0.1, 0.26, rep([[0, 40, 2, 110], [8, 40, 2, 100], [14, 40, 2, 106]], 16, 0, 6)),
      ],
    },
    victory: {
      id: `${themeId}_victory`, bpm: 126, totalSteps: 48, loop: false, echoWet: 0.2,
      channels: [
        ch('brass', -0.05, 0.26, victoryLead),
        ch('strings', 0.1, 0.16, victoryChords),
        ch('bass', 0, 0.24, rep([[0, 48, 4, 96], [4, 55, 4, 88], [8, 52, 4, 96], [12, 55, 4, 88]], 16, 0, 3)),
        ch('kick', 0, 0.28, rep([[0, 36, 2, 110], [8, 36, 2, 100]], 16, 0, 3)),
        ch('snare', 0.05, 0.2, rep([[4, 42, 1, 100], [12, 42, 1, 100]], 16, 0, 3)),
        ch('arp', 0.2, 0.14, rep([[0, 72, 1, 80], [2, 76, 1, 76], [4, 79, 1, 78], [6, 84, 1, 82]], 8, 0, 6)),
      ],
    },
    defeat: {
      id: `${themeId}_defeat`, bpm: 92, totalSteps: 48, loop: false, echoWet: 0.3,
      channels: [
        ch('flute', -0.1, 0.24, defeatLead),
        ch('strings', 0.15, 0.16, defeatPad),
        ch('bass', 0, 0.22, rep([[0, 45, 8, 86], [8, 41, 8, 82], [16, 40, 8, 84], [24, 36, 8, 80]], 16, 0, 3)),
        ch('taiko', 0, 0.24, rep([[0, 40, 4, 96], [16, 40, 4, 88]], 16, 0, 3)),
        ch('pad', 0.2, 0.12, defeatPad.map(([s, n, d, v]) => [s, n + 12, d, Math.round(v * 0.8)] as Note)),
      ],
    },
  };
}

export function buildSfx(): Record<string, any> {
  return {
    ranged: { label: 'Lemparan / panah bintang', layers: [
      { kind: 'tone', wave: 'triangle', fStart: 1100, fEnd: 340, dur: 0.14, gain: 0.11 },
      { kind: 'noise', filter: 'bandpass', fStart: 3000, fEnd: 900, q: 3.0, dur: 0.09, gain: 0.07 },
      { kind: 'tone', wave: 'sine', fStart: 1900, fEnd: 2400, dur: 0.08, delay: 0.02, gain: 0.06 },
    ] },
    melee: { label: 'Pukulan palu', layers: [
      { kind: 'tone', wave: 'square', fStart: 260, fEnd: 90, dur: 0.12, gain: 0.12 },
      { kind: 'noise', filter: 'lowpass', fStart: 1600, fEnd: 400, q: 1.2, dur: 0.1, gain: 0.09 },
      { kind: 'tone', wave: 'triangle', fStart: 880, fEnd: 660, dur: 0.16, delay: 0.04, gain: 0.07 },
    ] },
    heavyArtillery: { label: 'Meriam cangkang Bowser', layers: [
      { kind: 'tone', wave: 'sawtooth', fStart: 180, fEnd: 40, dur: 0.6, gain: 0.22 },
      { kind: 'noise', filter: 'lowpass', fStart: 900, fEnd: 120, q: 1.0, dur: 0.55, gain: 0.2 },
      { kind: 'tone', wave: 'sine', fStart: 70, fEnd: 35, dur: 0.7, delay: 0.04, gain: 0.18 },
      { kind: 'noise', filter: 'bandpass', fStart: 2200, fEnd: 600, q: 2.0, dur: 0.25, delay: 0.05, gain: 0.08 },
    ] },
    directArtillery: { label: 'Meriam pipa', layers: [
      { kind: 'tone', wave: 'square', fStart: 420, fEnd: 90, dur: 0.28, gain: 0.16 },
      { kind: 'noise', filter: 'bandpass', fStart: 1800, fEnd: 500, q: 2.2, dur: 0.22, gain: 0.13 },
      { kind: 'tone', wave: 'sine', fStart: 120, fEnd: 55, dur: 0.4, delay: 0.03, gain: 0.16 },
    ] },
    horn: { label: 'Tanduk kerajaan', layers: [
      { kind: 'tone', wave: 'sawtooth', fStart: 220, fEnd: 330, dur: 0.5, gain: 0.14 },
      { kind: 'tone', wave: 'square', fStart: 330, fEnd: 440, dur: 0.55, delay: 0.12, gain: 0.1 },
      { kind: 'tone', wave: 'triangle', fStart: 440, fEnd: 660, dur: 0.6, delay: 0.26, gain: 0.1 },
    ] },
    drum: { label: 'Gendang taiko', layers: [
      { kind: 'tone', wave: 'sine', fStart: 140, fEnd: 55, dur: 0.3, gain: 0.24 },
      { kind: 'noise', filter: 'lowpass', fStart: 600, fEnd: 150, q: 1.0, dur: 0.16, gain: 0.12 },
      { kind: 'tone', wave: 'triangle', fStart: 220, fEnd: 80, dur: 0.18, delay: 0.18, gain: 0.14 },
    ] },
    collapse: { label: 'Benteng runtuh', layers: [
      { kind: 'noise', filter: 'lowpass', fStart: 1200, fEnd: 100, q: 1.0, dur: 1.0, gain: 0.2 },
      { kind: 'tone', wave: 'sine', fStart: 90, fEnd: 30, dur: 1.0, gain: 0.22 },
      { kind: 'noise', filter: 'bandpass', fStart: 2600, fEnd: 700, q: 1.5, dur: 0.4, delay: 0.1, gain: 0.1 },
      { kind: 'tone', wave: 'square', fStart: 160, fEnd: 50, dur: 0.35, delay: 0.25, gain: 0.08 },
    ] },
    click: { label: 'Klik blok ?', layers: [
      { kind: 'tone', wave: 'square', fStart: 880, fEnd: 1320, dur: 0.06, gain: 0.09 },
      { kind: 'tone', wave: 'sine', fStart: 1760, fEnd: 1760, dur: 0.05, delay: 0.04, gain: 0.06 },
      { kind: 'noise', filter: 'highpass', fStart: 4000, fEnd: 2500, q: 1.0, dur: 0.04, gain: 0.04 },
    ] },
  };
}
