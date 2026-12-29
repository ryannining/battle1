/**
 * Upgraded sci-fi military audio config for Kerajaan Space Marine.
 * Strictly conforms to VOXEL_ASSET_CONTRACT_VOXEL.md §5.1 (music) & §5.2 (sfx):
 * - music: 4 slots (menu, battle, victory, defeat), <= 8 channels, notes = [step16th, midiNote, dur16th, velocity]
 * - sfx:   8 slots, <= 6 layers each using exact keys: kind, wave, filter, fStart, fEnd, q, dur, delay, gain.
 */
import type { P } from '../v4/kit.ts';

type Note = [number, number, number, number];

function repeatNotes(pattern: Note[], period: number, totalSteps: number): Note[] {
  const out: Note[] = [];
  for (let off = 0; off < totalSteps; off += period) {
    for (const [s, m, d, v] of pattern) {
      if (off + s < totalSteps) out.push([off + s, m, d, v]);
    }
  }
  return out;
}

export function buildMusic(): P {
  const menuSteps = 64;
  const battleSteps = 64;
  const victorySteps = 32;
  const defeatSteps = 32;

  return {
    menu: {
      bpm: 88,
      totalSteps: menuSteps,
      loop: true,
      echoWet: 0.28,
      channels: [
        {
          instrument: 'pad',
          pan: 0,
          gain: 0.18,
          notes: [
            [0, 50, 16, 78], [16, 53, 16, 82], [32, 55, 16, 84], [48, 52, 16, 76],
          ],
        },
        {
          instrument: 'strings',
          pan: -0.22,
          gain: 0.22,
          notes: [
            [0, 62, 16, 80], [16, 65, 16, 84], [32, 67, 16, 88], [48, 64, 16, 80],
          ],
        },
        {
          instrument: 'brass',
          pan: 0.18,
          gain: 0.24,
          notes: [
            [8, 50, 8, 86], [24, 57, 8, 92], [40, 55, 8, 88], [56, 50, 8, 84],
          ],
        },
        {
          instrument: 'lead',
          pan: 0.05,
          gain: 0.2,
          notes: [
            [4, 74, 4, 92], [8, 72, 4, 88], [12, 69, 8, 94],
            [24, 74, 4, 96], [28, 76, 4, 100], [32, 77, 12, 104],
            [48, 76, 4, 96], [52, 74, 4, 92], [56, 69, 8, 88],
          ],
        },
        {
          instrument: 'bass',
          pan: 0,
          gain: 0.28,
          notes: repeatNotes([
            [0, 38, 6, 98], [8, 38, 6, 90], [16, 41, 6, 98], [24, 41, 6, 90],
          ], 32, menuSteps),
        },
        {
          instrument: 'taiko',
          pan: 0,
          gain: 0.24,
          notes: repeatNotes([
            [0, 36, 2, 92], [12, 36, 2, 74], [16, 36, 2, 96], [28, 36, 2, 78],
          ], 32, menuSteps),
        },
      ],
    },
    battle: {
      bpm: 132,
      totalSteps: battleSteps,
      loop: true,
      echoWet: 0.18,
      channels: [
        {
          instrument: 'taiko',
          pan: 0,
          gain: 0.34,
          notes: repeatNotes([
            [0, 36, 2, 118], [3, 36, 1, 90], [6, 36, 2, 108], [10, 36, 2, 102], [14, 36, 2, 112],
          ], 16, battleSteps),
        },
        {
          instrument: 'kick',
          pan: 0,
          gain: 0.32,
          notes: repeatNotes([
            [0, 36, 1, 118], [4, 36, 1, 112], [8, 36, 1, 118], [12, 36, 1, 112],
          ], 16, battleSteps),
        },
        {
          instrument: 'snare',
          pan: 0.12,
          gain: 0.22,
          notes: repeatNotes([
            [4, 38, 1, 96], [12, 38, 1, 104], [15, 38, 1, 76],
          ], 16, battleSteps),
        },
        {
          instrument: 'hat',
          pan: -0.18,
          gain: 0.12,
          notes: repeatNotes([
            [2, 42, 1, 72], [6, 42, 1, 78], [10, 42, 1, 72], [14, 42, 1, 82],
          ], 16, battleSteps),
        },
        {
          instrument: 'bass',
          pan: 0,
          gain: 0.3,
          notes: [
            [0, 40, 3, 108], [4, 40, 3, 102], [8, 40, 3, 108], [12, 43, 3, 110],
            [16, 45, 3, 112], [20, 45, 3, 104], [24, 43, 3, 108], [28, 40, 3, 104],
            [32, 40, 3, 110], [36, 40, 3, 102], [40, 43, 3, 112], [44, 45, 3, 114],
            [48, 47, 3, 118], [52, 45, 3, 110], [56, 43, 3, 108], [60, 40, 3, 108],
          ],
        },
        {
          instrument: 'brass',
          pan: -0.16,
          gain: 0.28,
          notes: [
            [0, 52, 6, 112], [8, 55, 6, 114], [16, 59, 8, 118], [24, 57, 6, 110],
            [32, 52, 6, 114], [40, 55, 6, 116], [48, 60, 8, 122], [56, 59, 6, 114],
          ],
        },
        {
          instrument: 'strings',
          pan: 0.2,
          gain: 0.22,
          notes: repeatNotes([
            [0, 64, 2, 86], [2, 64, 2, 80], [4, 67, 2, 92], [6, 64, 2, 86],
            [8, 71, 4, 98], [12, 69, 4, 94],
          ], 16, battleSteps),
        },
        {
          instrument: 'synth_lead',
          pan: 0.04,
          gain: 0.2,
          notes: [
            [0, 76, 3, 102], [4, 79, 3, 106], [8, 76, 3, 100], [12, 74, 3, 98],
            [16, 76, 6, 110], [24, 81, 6, 114],
            [32, 79, 3, 108], [36, 76, 3, 102], [40, 74, 3, 100], [44, 76, 3, 104],
            [48, 83, 6, 118], [56, 81, 6, 112],
          ],
        },
      ],
    },
    victory: {
      bpm: 112,
      totalSteps: victorySteps,
      loop: false,
      echoWet: 0.28,
      channels: [
        {
          instrument: 'brass',
          pan: 0,
          gain: 0.34,
          notes: [
            [0, 55, 4, 116], [4, 62, 4, 118], [8, 67, 8, 124], [16, 71, 16, 126],
          ],
        },
        {
          instrument: 'strings',
          pan: -0.2,
          gain: 0.26,
          notes: [
            [0, 67, 8, 102], [8, 71, 8, 108], [16, 74, 16, 116],
          ],
        },
        {
          instrument: 'lead',
          pan: 0.14,
          gain: 0.24,
          notes: [
            [0, 79, 4, 116], [4, 81, 4, 118], [8, 83, 8, 124], [16, 86, 16, 126],
          ],
        },
        {
          instrument: 'bass',
          pan: 0,
          gain: 0.28,
          notes: [
            [0, 43, 8, 114], [8, 43, 8, 114], [16, 43, 16, 120],
          ],
        },
        {
          instrument: 'taiko',
          pan: 0,
          gain: 0.3,
          notes: [
            [0, 36, 2, 116], [6, 36, 2, 98], [8, 36, 2, 118], [16, 36, 4, 124],
          ],
        },
      ],
    },
    defeat: {
      bpm: 74,
      totalSteps: defeatSteps,
      loop: false,
      echoWet: 0.34,
      channels: [
        {
          instrument: 'pad',
          pan: 0,
          gain: 0.24,
          notes: [[0, 48, 16, 82], [16, 44, 16, 76]],
        },
        {
          instrument: 'strings',
          pan: -0.15,
          gain: 0.24,
          notes: [[0, 60, 8, 88], [8, 58, 8, 82], [16, 55, 16, 78]],
        },
        {
          instrument: 'brass',
          pan: 0.15,
          gain: 0.22,
          notes: [[0, 48, 8, 84], [16, 43, 16, 74]],
        },
        {
          instrument: 'bass',
          pan: 0,
          gain: 0.24,
          notes: [[0, 36, 16, 92], [16, 32, 16, 86]],
        },
      ],
    },
  };
}

export function buildSfx(): P {
  return {
    // Tembakan senapan serbu / pulse laser MA5C: crack tajam + body bark + chamber punch + zip laser + bolt clack + echo
    ranged: {
      label: 'Tembakan Senapan & Laser Pulse',
      layers: [
        { kind: 'noise', filter: 'highpass', fStart: 4200, fEnd: 1100, q: 0.7, dur: 0.045, gain: 0.34 },
        { kind: 'noise', filter: 'bandpass', fStart: 1650, fEnd: 380, q: 1.1, dur: 0.11, gain: 0.38 },
        { kind: 'tone', wave: 'triangle', fStart: 240, fEnd: 52, dur: 0.09, gain: 0.36 },
        { kind: 'tone', wave: 'sawtooth', fStart: 1950, fEnd: 260, dur: 0.085, gain: 0.14 },
        { kind: 'noise', filter: 'bandpass', fStart: 3600, fEnd: 2200, q: 3.5, delay: 0.045, dur: 0.035, gain: 0.14 },
        { kind: 'noise', filter: 'lowpass', fStart: 780, fEnd: 160, q: 0.6, delay: 0.025, dur: 0.24, gain: 0.18 },
      ],
    },
    // Tebasan Pedang Energi / Palu Gravitasi: crack plasma + swoosh + dengung + benturan baja + shock thud
    melee: {
      label: 'Pedang Energi & Benturan Gravitasi',
      layers: [
        { kind: 'noise', filter: 'highpass', fStart: 5200, fEnd: 1400, q: 1.4, dur: 0.06, gain: 0.28 },
        { kind: 'tone', wave: 'sawtooth', fStart: 620, fEnd: 190, dur: 0.19, gain: 0.24 },
        { kind: 'tone', wave: 'square', fStart: 310, fEnd: 115, dur: 0.21, gain: 0.14 },
        { kind: 'tone', wave: 'triangle', fStart: 1380, fEnd: 460, delay: 0.02, dur: 0.09, gain: 0.18 },
        { kind: 'tone', wave: 'sine', fStart: 175, fEnd: 42, dur: 0.16, gain: 0.34 },
        { kind: 'noise', filter: 'bandpass', fStart: 2200, fEnd: 620, q: 2.0, delay: 0.025, dur: 0.16, gain: 0.2 },
      ],
    },
    // Meriam Tank Scorpion 90mm & ledakan besar: blast crack + roar + sub boom + steel punch + echo + rumble
    heavyArtillery: {
      label: 'Meriam Tank Scorpion & Ledakan Besar',
      layers: [
        { kind: 'noise', filter: 'highpass', fStart: 3400, fEnd: 420, q: 0.6, dur: 0.12, gain: 0.42 },
        { kind: 'noise', filter: 'lowpass', fStart: 1450, fEnd: 110, q: 0.85, dur: 0.58, gain: 0.44 },
        { kind: 'tone', wave: 'sine', fStart: 125, fEnd: 26, dur: 0.68, gain: 0.45 },
        { kind: 'tone', wave: 'sawtooth', fStart: 210, fEnd: 44, dur: 0.26, gain: 0.26 },
        { kind: 'noise', filter: 'lowpass', fStart: 640, fEnd: 95, q: 0.7, delay: 0.14, dur: 0.78, gain: 0.32 },
        { kind: 'tone', wave: 'triangle', fStart: 78, fEnd: 24, delay: 0.12, dur: 0.88, gain: 0.28 },
      ],
    },
    // Railgun Gauss / Laser Berat: capacitor crack + hypervelocity laser zip + harmonic whine + recoil boom + plasma arc
    directArtillery: {
      label: 'Tembakan Railgun Gauss & Plasma',
      layers: [
        { kind: 'noise', filter: 'highpass', fStart: 6800, fEnd: 1800, q: 0.9, dur: 0.065, gain: 0.36 },
        { kind: 'tone', wave: 'sawtooth', fStart: 3200, fEnd: 140, dur: 0.22, gain: 0.28 },
        { kind: 'tone', wave: 'square', fStart: 1680, fEnd: 220, dur: 0.18, gain: 0.18 },
        { kind: 'tone', wave: 'sine', fStart: 220, fEnd: 38, dur: 0.28, gain: 0.42 },
        { kind: 'noise', filter: 'bandpass', fStart: 2800, fEnd: 560, q: 2.8, delay: 0.02, dur: 0.24, gain: 0.3 },
        { kind: 'noise', filter: 'lowpass', fStart: 920, fEnd: 140, q: 0.9, delay: 0.08, dur: 0.38, gain: 0.22 },
      ],
    },
    // Terompet Perang UNSC Brass Fanfare (chord D3-A3-D4-A4 + breath attack)
    horn: {
      label: 'Terompet Perang UNSC',
      layers: [
        { kind: 'tone', wave: 'sawtooth', fStart: 146, fEnd: 147, dur: 0.72, gain: 0.22 },
        { kind: 'tone', wave: 'sawtooth', fStart: 220, fEnd: 220, delay: 0.04, dur: 0.68, gain: 0.18 },
        { kind: 'tone', wave: 'triangle', fStart: 294, fEnd: 296, delay: 0.06, dur: 0.7, gain: 0.2 },
        { kind: 'tone', wave: 'sine', fStart: 440, fEnd: 440, delay: 0.12, dur: 0.62, gain: 0.12 },
        { kind: 'noise', filter: 'bandpass', fStart: 1100, fEnd: 650, q: 2.5, dur: 0.16, gain: 0.11 },
        { kind: 'tone', wave: 'sine', fStart: 147, fEnd: 144, delay: 0.32, dur: 0.56, gain: 0.14 },
      ],
    },
    // Genderang Perang / Tactical Drop Impact
    drum: {
      label: 'Genderang Komando Taktis',
      layers: [
        { kind: 'noise', filter: 'bandpass', fStart: 1850, fEnd: 620, q: 1.8, dur: 0.04, gain: 0.28 },
        { kind: 'tone', wave: 'sine', fStart: 148, fEnd: 44, dur: 0.24, gain: 0.42 },
        { kind: 'tone', wave: 'triangle', fStart: 215, fEnd: 82, dur: 0.16, gain: 0.24 },
        { kind: 'noise', filter: 'highpass', fStart: 2600, fEnd: 1200, q: 1.1, dur: 0.075, gain: 0.22 },
        { kind: 'tone', wave: 'sine', fStart: 68, fEnd: 32, delay: 0.02, dur: 0.34, gain: 0.26 },
      ],
    },
    // Ledakan Bangunan & Runtuhan Beton bertingkat
    collapse: {
      label: 'Ledakan & Runtuhan Benteng',
      layers: [
        { kind: 'noise', filter: 'highpass', fStart: 2900, fEnd: 380, q: 0.7, dur: 0.14, gain: 0.38 },
        { kind: 'tone', wave: 'sine', fStart: 108, fEnd: 24, dur: 0.85, gain: 0.45 },
        { kind: 'noise', filter: 'lowpass', fStart: 980, fEnd: 95, q: 0.8, dur: 0.92, gain: 0.42 },
        { kind: 'noise', filter: 'bandpass', fStart: 1650, fEnd: 420, q: 1.5, delay: 0.18, dur: 0.48, gain: 0.3 },
        { kind: 'noise', filter: 'bandpass', fStart: 1250, fEnd: 260, q: 1.7, delay: 0.42, dur: 0.64, gain: 0.26 },
        { kind: 'tone', wave: 'triangle', fStart: 62, fEnd: 22, delay: 0.3, dur: 0.86, gain: 0.3 },
      ],
    },
    // Klik UI taktis Halo HUD
    click: {
      label: 'Klik HUD Taktis',
      layers: [
        { kind: 'tone', wave: 'sine', fStart: 1680, fEnd: 1240, dur: 0.045, gain: 0.18 },
        { kind: 'noise', filter: 'highpass', fStart: 5400, fEnd: 3200, q: 2.2, dur: 0.022, gain: 0.14 },
        { kind: 'tone', wave: 'triangle', fStart: 2520, fEnd: 2180, delay: 0.025, dur: 0.04, gain: 0.1 },
      ],
    },
  };
}
