/**
 * RealEngineSoundProfiles — Ultra-Realism Physical Acoustic Profiles for RealEngines (v2)
 *
 * Tuned for the per-cylinder multi-runner waveguide + X/H-pipe crossover + metallic allpass dispersion
 * + dual on-load/off-load combustion physics + procedural exhaust-body ConvolverNode IR pipeline.
 */

export const REAL_ENGINE_SOUND_PROFILES = {
  /**
   * 1LR — Toyota / Yamaha 1LR-GUE (Lexus LFA, 4.8L 72° V10 NA, 10-ITB, Titanium Exhaust)
   */
  '1LR': {
    name: '1LR-GUE (Lexus LFA 4.8L V10)',
    orders: [2.5, 5.0, 7.5, 10.0],
    gains: [0.28, 0.72, 0.42, 0.44],
    waveType: 'v10_scream',
    detuneCents: [-2, 0, 2.5, -2.5],
    // True 72° even-fire V10 firing sequence (1-6-5-10-2-7-3-8-4-9) -> strictly alternating L/R banks
    firingAnglesDeg: [0, 72, 144, 216, 288, 360, 432, 504, 576, 648],
    firingBanks: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    pulseWidthDeg: 31,
    pulseSharpness: 3.05,
    rotaryMode: false,
    // Equal-length 5-into-1 titanium headers -> crystal-clear phase-aligned V10 scream!
    bankDelayMsA: 1.38,
    bankDelayMsB: 1.42,
    tailDelayMs: 2.45,
    runnerSpread: 0.018,
    runnerFeedback: 0.32,
    crossoverMix: 0.34,
    pipeFeedback: 0.55,
    pipeDispersion: 0.44,
    helmholtzHz: 185,
    helmholtzQ: 2.5,
    helmholtzGain: 0.26,
    // 10-ITB + Yamaha ribbed surge tank induction howl
    intakeLevel: 0.90,
    intakePipeMs: 1.48,
    mechNoiseLevel: 0.30,
    offLoadHollow: 0.82,
    ignitionJitterDeg: 0.9,
    subBassGain: 0.32,
    formants: [
      { freqBase: 760, freqRpm: 1880, q: 2.65, gain: 0.96 },
      { freqBase: 2180, freqRpm: 3280, q: 2.95, gain: 1.06 },
    ],
    formant3: { freqBase: 3680, freqRpm: 2980, q: 2.75, gain: 0.78 },
    // Subtle Yamaha surge-tank octave + perfect-5th standing-wave reinforcement
    harmonicResonance: {
      orders: [2.5, 5.0, 7.5, 10.0],
      gains: [0.18, 0.50, 0.40, 0.32],
      level: 0.46,
      rpmCurveExp: 1.20,
      brightness: 0.90,
    },
    irPreset: 'titanium_scream',
    irWet: 0.58,
    drive: 3.25,
    rotaryBrap: 0,
    turboWhine: 0,
    exhaustCrack: 0.76,
    overrunToneHz: 620,
    overrunRate: 1.08,
  },

  /**
   * R26B — Mazda R26B (Mazda 787B, 2.6L 4-Rotor Peripheral-Port Wankel NA)
   */
  R26B: {
    name: 'R26B (Mazda 787B 4-Rotor)',
    orders: [2.0, 4.0, 8.0, 12.0],
    gains: [0.30, 0.72, 0.56, 0.44],
    waveType: 'rotary_4r_banshee',
    detuneCents: [-3, 0, 4, -5],
    // 4-Rotor Wankel: 4 combustion events per 360° crank rev (8 per 720°)
    firingAnglesDeg: [0, 90, 180, 270, 360, 450, 540, 630],
    firingBanks: [0, 1, 0, 1, 0, 1, 0, 1],
    pulseWidthDeg: 24,
    pulseSharpness: 3.40,
    rotaryMode: true,
    rotaryBrap: 1.0,
    brapStyle: 'peripheral',
    brapCutoffRpm: 3800,
    // Equal-length straight-pipe Le Mans Inconel/titanium headers
    bankDelayMsA: 1.32,
    bankDelayMsB: 1.44,
    tailDelayMs: 2.48,
    runnerSpread: 0.025,
    runnerFeedback: 0.42,
    crossoverMix: 0.38,
    pipeFeedback: 0.58,
    pipeDispersion: 0.48,
    helmholtzHz: 220,
    helmholtzQ: 2.4,
    helmholtzGain: 0.18,
    // Telescopic variable-length intake trumpets
    intakeLevel: 0.82,
    intakePipeMs: 1.28,
    mechNoiseLevel: 0.32,
    offLoadHollow: 0.88,
    ignitionJitterDeg: 2.8,
    subBassGain: 0.26,
    formants: [
      { freqBase: 920, freqRpm: 1850, q: 3.1, gain: 0.88 },
      { freqBase: 2400, freqRpm: 3180, q: 3.4, gain: 0.92 },
    ],
    formant3: { freqBase: 4120, freqRpm: 3150, q: 3.1, gain: 0.66 },
    harmonicResonance: {
      orders: [2.0, 4.0, 8.0, 12.0],
      gains: [0.18, 0.48, 0.36, 0.24],
      level: 0.36,
      rpmCurveExp: 1.4,
      brightness: 0.92,
    },
    irPreset: 'titanium_race',
    irWet: 0.58,
    drive: 3.55,
    turboWhine: 0,
    exhaustCrack: 0.96,
    overrunToneHz: 680,
    overrunRate: 1.38,
  },

  /**
   * HellcatV8 — Dodge / SRT 6.2L Supercharged HEMI V8 ("Hellcat")
   */
  HellcatV8: {
    name: 'Hellcat 6.2L Supercharged HEMI V8',
    orders: [1.5, 2.0, 4.0, 6.0],
    gains: [0.34, 0.54, 0.64, 0.26],
    waveType: 'v8_muscle',
    detuneCents: [-9, -3, 5, -6],
    // True Chrysler HEMI 1-8-4-3-6-5-7-2 bank sequence across 720° crank
    firingAnglesDeg: [0, 90, 180, 270, 360, 450, 540, 630],
    firingBanks: [0, 1, 1, 0, 1, 0, 0, 1],
    pulseWidthDeg: 54,
    pulseSharpness: 1.55,
    rotaryMode: false,
    // Deep unequal muscle headers + H-Pipe + big dual tailpipes
    bankDelayMsA: 3.05,
    bankDelayMsB: 3.92,
    tailDelayMs: 6.75,
    runnerSpread: 0.16,
    runnerFeedback: 0.24,
    crossoverMix: 0.16,
    pipeFeedback: 0.44,
    pipeDispersion: 0.28,
    helmholtzHz: 88,
    helmholtzQ: 2.6,
    helmholtzGain: 0.42,
    intakeLevel: 0.52,
    intakePipeMs: 2.45,
    mechNoiseLevel: 0.22,
    offLoadHollow: 0.72,
    ignitionJitterDeg: 2.4,
    subBassGain: 0.72,
    formants: [
      { freqBase: 195, freqRpm: 540, q: 1.75, gain: 0.88 },
      { freqBase: 920, freqRpm: 1420, q: 2.2, gain: 0.58 },
    ],
    formant3: { freqBase: 2450, freqRpm: 1850, q: 2.0, gain: 0.34 },
    harmonicResonance: {
      orders: [1.5, 2.0, 4.0, 6.0],
      gains: [0.24, 0.34, 0.36, 0.14],
      level: 0.16,
      rpmCurveExp: 0.85,
      brightness: 0.40,
    },
    // Signature Hellcat 2.4L IHI Twin-Screw Supercharger (2.36:1 pulley, 3x5 lobes, bypass-valve reactive!)
    scOrderRatio: 11.8,
    scWhineGain: 2.90,
    scHarmonicMix: 0.68,
    scAirRush: 0.62,
    irPreset: 'muscle_deep',
    irWet: 0.54,
    drive: 3.25,
    rotaryBrap: 0,
    turboWhine: 0,
    exhaustCrack: 0.68,
    overrunToneHz: 340,
    overrunRate: 1.0,
  },

  /**
   * M159 — Mercedes-AMG M159 (SLS AMG, 6.2L 90° DOHC Cross-Plane V8 NA)
   */
  M159: {
    name: 'M159 (Mercedes-AMG SLS 6.2L V8)',
    orders: [2.0, 3.0, 4.0, 8.0],
    gains: [0.46, 0.34, 0.66, 0.36],
    waveType: 'v8_muscle',
    detuneCents: [-6, 4, 0, -4],
    // True AMG M159 1-5-4-2-6-3-7-8 firing bank cadence
    firingAnglesDeg: [0, 90, 180, 270, 360, 450, 540, 630],
    firingBanks: [0, 1, 0, 0, 1, 0, 1, 1],
    pulseWidthDeg: 40,
    pulseSharpness: 2.38,
    rotaryMode: false,
    // AMG tuned long-tube headers into aggressive X-pipe crossover -> tearing metallic "AMG Thunder" bark!
    bankDelayMsA: 2.24,
    bankDelayMsB: 2.96,
    tailDelayMs: 4.82,
    runnerSpread: 0.085,
    runnerFeedback: 0.34,
    crossoverMix: 0.44,
    pipeFeedback: 0.50,
    pipeDispersion: 0.42,
    helmholtzHz: 118,
    helmholtzQ: 2.4,
    helmholtzGain: 0.34,
    intakeLevel: 0.72,
    intakePipeMs: 2.05,
    mechNoiseLevel: 0.26,
    offLoadHollow: 0.84,
    ignitionJitterDeg: 2.0,
    subBassGain: 0.62,
    formants: [
      { freqBase: 280, freqRpm: 780, q: 2.05, gain: 0.90 },
      { freqBase: 1280, freqRpm: 1920, q: 2.75, gain: 0.76 },
    ],
    formant3: { freqBase: 2750, freqRpm: 2150, q: 2.6, gain: 0.56 },
    harmonicResonance: {
      orders: [2.0, 3.0, 4.0, 8.0],
      gains: [0.28, 0.24, 0.42, 0.22],
      level: 0.22,
      rpmCurveExp: 1.12,
      brightness: 0.72,
    },
    irPreset: 'amg_bark',
    irWet: 0.56,
    drive: 3.38,
    rotaryBrap: 0,
    turboWhine: 0,
    exhaustCrack: 0.96,
    overrunToneHz: 410,
    overrunRate: 1.55,
  },

  /**
   * RA109E — 3.0L F1 V10 with Real Multi-RPM Sampled Audio Bank (4,000 – 15,000 rpm)
   * Uses SampledEnginePlayer (seamless equal-power crossfade loops + pitch tracking + Doppler + TV echo)
   * with physical V10 fallback parameters kept ready during initial buffer decode.
   */
  RA109E: {
    name: 'RA109E (3.0L F1 V10 · Real Sampled)',
    orders: [2.5, 5.0, 10.0, 15.0],
    gains: [0.30, 0.72, 0.50, 0.36],
    waveType: 'v10_scream',
    detuneCents: [-2, 0, 2, -2],
    firingAnglesDeg: [0, 72, 144, 216, 288, 360, 432, 504, 576, 648],
    firingBanks: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    pulseWidthDeg: 26,
    pulseSharpness: 3.1,
    rotaryMode: false,
    bankDelayMsA: 1.25,
    bankDelayMsB: 1.30,
    tailDelayMs: 2.25,
    runnerSpread: 0.015,
    runnerFeedback: 0.35,
    crossoverMix: 0.36,
    pipeFeedback: 0.55,
    pipeDispersion: 0.45,
    intakeLevel: 0.78,
    subBassGain: 0.24,
    formants: [
      { freqBase: 900, freqRpm: 2150, q: 2.8, gain: 0.88 },
      { freqBase: 2450, freqRpm: 3600, q: 3.1, gain: 0.92 },
    ],
    formant3: { freqBase: 4100, freqRpm: 3200, q: 2.9, gain: 0.64 },
    irPreset: 'titanium_scream',
    irWet: 0.48,
    drive: 2.9,
    rotaryBrap: 0,
    turboWhine: 0,
    exhaustCrack: 0.86,
    overrunToneHz: 680,
    overrunRate: 1.25,
    sampleBank: {
      masterGain: 1.05,
      // Real-recorded V10 RPM samples (auto-trimmed & equal-power loop-welded on load!)
      layers: [
        { rpm: 4000, url: './src/assets/audio/RA109E-V10/V10-4000rpm.mp3', gainScale: 0.80 },
        { rpm: 6000, url: './src/assets/audio/RA109E-V10/V10-6000rpm_audio.mp3', gainScale: 0.88 },
        { rpm: 8000, url: './src/assets/audio/RA109E-V10/V10-8000rpm_audio.mp3', gainScale: 0.94 },
        { rpm: 10000, url: './src/assets/audio/RA109E-V10/V10-10000rpm_audio.mp3', gainScale: 1.00 },
        { rpm: 12000, url: './src/assets/audio/RA109E-V10/V10-12000rpm_audio.mp3', gainScale: 1.04 },
        { rpm: 14000, url: './src/assets/audio/RA109E-V10/V10-14000rpm_audio.mp3', gainScale: 1.08 },
        { rpm: 15000, url: './src/assets/audio/RA109E-V10/V10-15000rpm_audio.mp3', gainScale: 1.12 },
      ],
    },
  },
};
