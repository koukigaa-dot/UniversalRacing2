/**
 * Acoustic synthesis profiles for all 14 engine architectures.
 * Firing order multiplier = fundamental exhaust pulses per crankshaft revolution (RPM / 60).
 * Special precision tuning for V10, V12, and 4-Rotor (R4).
 */
export const ENGINE_SOUND_PROFILES = {
  I3: {
    name: 'Inline-3',
    // 1.5 firing pulses per rev — quirky thrummy odd-cylinder pulse
    orders: [0.75, 1.5, 3.0, 4.5],
    gains: [0.28, 0.55, 0.34, 0.16],
    waveType: 'piston_raspy',
    detuneCents: [0, 0, 4, -5],
    formants: [
      { freqBase: 320, freqRpm: 580, q: 1.8, gain: 0.7 },
      { freqBase: 920, freqRpm: 1100, q: 2.2, gain: 0.45 },
    ],
    drive: 2.4,
    rotaryBrap: 0,
    turboWhine: 0.12,
    exhaustCrack: 0.35,
  },
  I4: {
    name: 'Inline-4',
    orders: [1.0, 2.0, 4.0, 6.0],
    gains: [0.22, 0.58, 0.38, 0.20],
    waveType: 'piston_raspy',
    detuneCents: [0, 0, 5, -4],
    formants: [
      { freqBase: 360, freqRpm: 750, q: 2.0, gain: 0.72 },
      { freqBase: 1150, freqRpm: 1650, q: 2.6, gain: 0.52 },
    ],
    drive: 2.8,
    rotaryBrap: 0,
    turboWhine: 0.15,
    exhaustCrack: 0.45,
  },
  I6: {
    name: 'Inline-6',
    // Classic smooth metallic singing 3.0x inline-6
    orders: [1.5, 3.0, 6.0, 9.0],
    gains: [0.24, 0.56, 0.42, 0.22],
    waveType: 'smooth_sport',
    detuneCents: [0, -3, 3, 6],
    formants: [
      { freqBase: 440, freqRpm: 920, q: 2.2, gain: 0.75 },
      { freqBase: 1450, freqRpm: 1950, q: 3.0, gain: 0.55 },
    ],
    drive: 2.3,
    rotaryBrap: 0,
    turboWhine: 0.10,
    exhaustCrack: 0.48,
  },
  F4: {
    name: 'Flat-4 Boxer',
    // Iconic unequal-length header Boxer rumble (strong 1.0x & 1.5x beat under 2.0x)
    orders: [1.0, 1.5, 2.0, 4.0],
    gains: [0.46, 0.34, 0.48, 0.24],
    waveType: 'boxer_rumble',
    detuneCents: [-10, 8, 0, 5],
    formants: [
      { freqBase: 230, freqRpm: 480, q: 1.9, gain: 0.85 },
      { freqBase: 860, freqRpm: 1150, q: 2.1, gain: 0.44 },
    ],
    drive: 3.0,
    rotaryBrap: 0,
    turboWhine: 0.22,
    exhaustCrack: 0.55,
  },
  F6: {
    name: 'Flat-6 GT',
    // Porsche GT3 metallic air-sliced flat-6 shriek
    orders: [1.5, 3.0, 6.0, 9.0],
    gains: [0.22, 0.50, 0.48, 0.30],
    waveType: 'metallic_scream',
    detuneCents: [-5, 3, -3, 7],
    formants: [
      { freqBase: 520, freqRpm: 1150, q: 2.6, gain: 0.75 },
      { freqBase: 1850, freqRpm: 2450, q: 3.4, gain: 0.65 },
    ],
    drive: 2.7,
    rotaryBrap: 0,
    turboWhine: 0,
    exhaustCrack: 0.58,
  },
  R2: {
    name: '2-Rotor Wankel (13B)',
    // Sharp rotary exhaust port blowdown + peripheral port idle brap
    orders: [1.0, 2.0, 4.0, 6.0],
    gains: [0.28, 0.60, 0.46, 0.32],
    waveType: 'rotary_pulse',
    detuneCents: [0, 4, -4, 8],
    formants: [
      { freqBase: 680, freqRpm: 1200, q: 3.0, gain: 0.78 },
      { freqBase: 1950, freqRpm: 2400, q: 3.6, gain: 0.62 },
    ],
    drive: 3.5,
    rotaryBrap: 0.65,
    turboWhine: 0.18,
    exhaustCrack: 0.72,
  },
  R4: {
    name: '4-Rotor Wankel (26B / 787B)',
    // Legendary Mazda 787B Banshee Wail!
    // 4 firing faces per rev (4.0x dominant) + sharp apex-seal harmonic comb (2x, 4x, 8x, 12x)
    // + iconic peripheral-port idle "brap-brap-brap" + nasal resonant upper formant!
    orders: [2.0, 4.0, 8.0, 12.0],
    gains: [0.30, 0.66, 0.52, 0.36],
    waveType: 'rotary_4r_banshee',
    detuneCents: [-4, 0, 5, -6],
    formants: [
      { freqBase: 980, freqRpm: 1650, q: 3.4, gain: 0.85 },
      { freqBase: 2450, freqRpm: 2850, q: 3.8, gain: 0.82 },
    ],
    drive: 3.8,
    rotaryBrap: 0.85,
    turboWhine: 0,
    exhaustCrack: 0.85,
  },
  V6: {
    name: 'V6',
    orders: [1.5, 3.0, 4.5, 6.0],
    gains: [0.34, 0.56, 0.28, 0.30],
    waveType: 'piston_raspy',
    detuneCents: [-6, 0, 6, -4],
    formants: [
      { freqBase: 390, freqRpm: 880, q: 2.1, gain: 0.74 },
      { freqBase: 1320, freqRpm: 1850, q: 2.6, gain: 0.52 },
    ],
    drive: 2.9,
    rotaryBrap: 0,
    turboWhine: 0.14,
    exhaustCrack: 0.50,
  },
  V8: {
    name: 'V8',
    // Muscular cross-plane/flat-plane GT3 V8 thunder
    orders: [2.0, 4.0, 6.0, 8.0],
    gains: [0.46, 0.60, 0.26, 0.30],
    waveType: 'v8_muscle',
    detuneCents: [-8, 0, 7, -5],
    formants: [
      { freqBase: 260, freqRpm: 680, q: 1.8, gain: 0.86 },
      { freqBase: 1120, freqRpm: 1650, q: 2.5, gain: 0.54 },
    ],
    drive: 3.2,
    rotaryBrap: 0,
    turboWhine: 0,
    exhaustCrack: 0.65,
  },
  V10: {
    name: 'V10 (F1 / LFA Howl)',
    // Iconic V10 metallic scream!
    // 5.0x firing fundamental + 2.5x odd-bank 5-cyl growl + soaring 10.0x & 15.0x harmonic wail
    orders: [2.5, 5.0, 10.0, 15.0],
    gains: [0.34, 0.68, 0.48, 0.30],
    waveType: 'v10_scream',
    detuneCents: [-4, 0, 4, -3],
    formants: [
      { freqBase: 880, freqRpm: 1950, q: 2.8, gain: 0.84 },
      { freqBase: 2300, freqRpm: 3200, q: 3.2, gain: 0.78 },
    ],
    drive: 3.1,
    rotaryBrap: 0,
    turboWhine: 0,
    exhaustCrack: 0.78,
  },
  V12: {
    name: 'V12 (F1 / Symphony Shriek)',
    // Pure, operatic, ultra-high-frequency V12 harmonic symmetry!
    // Dual balanced I6 banks (3.0x) singing together at 6.0x + shimmering 12.0x & 18.0x
    orders: [3.0, 6.0, 6.0, 12.0],
    gains: [0.24, 0.56, 0.48, 0.42],
    waveType: 'v12_symphony',
    detuneCents: [0, -3.5, +3.5, 0], // Dual left/right 6-into-1 bank chorus shimmer!
    formants: [
      { freqBase: 1050, freqRpm: 2350, q: 2.6, gain: 0.82 },
      { freqBase: 2800, freqRpm: 3800, q: 3.0, gain: 0.84 },
    ],
    drive: 2.4,
    rotaryBrap: 0,
    turboWhine: 0,
    exhaustCrack: 0.70,
  },
  V16: {
    name: 'V16',
    // Colossal velvety 8.0x firing turbine-like V16 howl
    orders: [4.0, 8.0, 8.0, 16.0],
    gains: [0.34, 0.54, 0.42, 0.28],
    waveType: 'smooth_sport',
    detuneCents: [-4, -2, 3, 0],
    formants: [
      { freqBase: 720, freqRpm: 1750, q: 2.3, gain: 0.80 },
      { freqBase: 2100, freqRpm: 3000, q: 2.7, gain: 0.65 },
    ],
    drive: 2.5,
    rotaryBrap: 0,
    turboWhine: 0.12,
    exhaustCrack: 0.55,
  },
  W16: {
    name: 'W16 Quad-Turbo',
    // Massive low-end W16 bass pressure + twin/quad turbo induction whistle!
    orders: [2.0, 4.0, 8.0, 12.0],
    gains: [0.40, 0.46, 0.48, 0.22],
    waveType: 'v8_muscle',
    detuneCents: [-6, 4, -2, 5],
    formants: [
      { freqBase: 340, freqRpm: 950, q: 1.9, gain: 0.84 },
      { freqBase: 1450, freqRpm: 2200, q: 2.4, gain: 0.56 },
    ],
    drive: 2.9,
    rotaryBrap: 0,
    turboWhine: 0.45,
    exhaustCrack: 0.60,
  },
  W24: {
    name: 'W24 Hyper-Turbine',
    // Hyper-smooth 24-cylinder wall of harmonic jet-like sound + strong turbine whistle
    orders: [3.0, 6.0, 12.0, 18.0],
    gains: [0.34, 0.48, 0.46, 0.26],
    waveType: 'v12_symphony',
    detuneCents: [-5, 3, -3, 4],
    formants: [
      { freqBase: 640, freqRpm: 1650, q: 2.1, gain: 0.82 },
      { freqBase: 2250, freqRpm: 3400, q: 2.6, gain: 0.70 },
    ],
    drive: 2.6,
    rotaryBrap: 0,
    turboWhine: 0.52,
    exhaustCrack: 0.65,
  },
};

export function getEngineSoundProfile(engineTypeId) {
  return ENGINE_SOUND_PROFILES[engineTypeId] || ENGINE_SOUND_PROFILES.V8;
}
