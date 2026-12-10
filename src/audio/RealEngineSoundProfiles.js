/**
 * RealEngineSoundProfiles — Authentic Physical Acoustic Synthesis Profiles for RealEngines
 *
 * Each profile models real-world firing order, cylinder bank grouping, exhaust header waveguide lengths,
 * triple resonant formants, harmonic standing-wave orders, intake plenum bark, and forced-induction acoustics.
 */

export const REAL_ENGINE_SOUND_PROFILES = {
  /**
   * 1LR — Toyota / Yamaha 1LR-GUE (Lexus LFA, 4.8L 72° V10 NA, 10-ITB, Titanium Exhaust)
   * Acoustic signature:
   *  - True 72° even-fire V10 firing order (1-6-5-10-2-7-3-8-4-9) -> L/R alternating banks
   *  - Yamaha-engineered octave + perfect-fifth harmonic blend: 2.5x, 5.0x (primary), 7.5x (5th), 10.0x (octave)
   *  - Equal-length thin-wall titanium manifold & muffler -> soaring brass/violin-like high-RPM shriek
   *  - Crisp 10-ITB surge-tank induction bark through front sound channels under throttle
   */
  '1LR': {
    name: '1LR-GUE (Lexus LFA 4.8L V10)',
    orders: [2.5, 5.0, 7.5, 10.0],
    gains: [0.28, 0.72, 0.42, 0.44],
    waveType: 'v10_scream',
    detuneCents: [-2, 0, 2.5, -2.5],
    // 72° even-fire V10: L=[1,3,5,7,9], R=[2,4,6,8,10] -> alternating banks every 72°
    firingAnglesDeg: [0, 72, 144, 216, 288, 360, 432, 504, 576, 648],
    firingBanks: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    pulseWidthDeg: 29,
    pulseSharpness: 2.95,
    rotaryMode: false,
    // Nearly equal-length titanium headers for pure singing resonance
    bankDelayMsA: 1.38,
    bankDelayMsB: 1.43,
    tailDelayMs: 2.48,
    pipeFeedback: 0.56,
    intakeLevel: 0.76,
    subBassGain: 0.30,
    formants: [
      { freqBase: 760, freqRpm: 1850, q: 2.8, gain: 0.88 },
      { freqBase: 2150, freqRpm: 3250, q: 3.1, gain: 0.96 },
    ],
    // 3rd formant: Yamaha surge tank & titanium muffler upper shimmer (3.6–6.6 kHz)
    formant3: { freqBase: 3650, freqRpm: 2950, q: 2.9, gain: 0.66 },
    // Yamaha "Angel's Roar" musical harmonic tube resonance (5th + 7.5th perfect-5th + 10th octave!)
    harmonicResonance: {
      orders: [2.5, 5.0, 7.5, 10.0],
      gains: [0.18, 0.50, 0.38, 0.32],
      level: 0.44,
      rpmCurveExp: 1.25,
      brightness: 0.92,
    },
    drive: 2.95,
    rotaryBrap: 0,
    turboWhine: 0,
    exhaustCrack: 0.74,
    overrunToneHz: 620,
    overrunRate: 1.05,
  },

  /**
   * R26B — Mazda R26B (Mazda 787B, 2.6L 4-Rotor Peripheral-Port Wankel NA)
   * Acoustic signature:
   *  - 4 rotors at 90° eccentric phasing -> 4 blowdowns per crank rev (8 per 720°)
   *  - Aggressive peripheral-port idle overlap ("brap-brap-brap" lumpy misfire cadence at 1,600–3,200 rpm)
   *  - Razor-sharp port uncover impulse -> dense 4x / 8x / 12x / 16x harmonic wall
   *  - Continuously variable telescopic intake trumpets -> piercing metallic Le Mans banshee howl at 6,000–9,000 rpm
   *  - Loud straight-pipe racing overrun pops & shift bangs
   */
  R26B: {
    name: 'R26B (Mazda 787B 4-Rotor)',
    orders: [2.0, 4.0, 8.0, 12.0],
    gains: [0.30, 0.72, 0.56, 0.44],
    waveType: 'rotary_4r_banshee',
    detuneCents: [-3, 0, 4, -5],
    // 4-Rotor Wankel: 4 combustion pulses per 360° crank revolution (8 per 720°)
    firingAnglesDeg: [0, 90, 180, 270, 360, 450, 540, 630],
    firingBanks: [0, 1, 0, 1, 0, 1, 0, 1],
    pulseWidthDeg: 25,
    pulseSharpness: 3.35,
    rotaryMode: true,
    rotaryBrap: 1.0,
    brapStyle: 'peripheral',
    brapCutoffRpm: 3800,
    bankDelayMsA: 1.34,
    bankDelayMsB: 1.46,
    tailDelayMs: 2.52,
    pipeFeedback: 0.59,
    intakeLevel: 0.72,
    subBassGain: 0.28,
    formants: [
      { freqBase: 920, freqRpm: 1820, q: 3.2, gain: 0.88 },
      { freqBase: 2380, freqRpm: 3150, q: 3.5, gain: 0.90 },
    ],
    // 3rd formant: piercing 4-rotor straight-pipe nasal metallic shriek (4.1–7.2 kHz)
    formant3: { freqBase: 4100, freqRpm: 3100, q: 3.2, gain: 0.62 },
    // Pure 4-rotor straight-pipe standing-wave scream (2x core + 4x primary + 8x/12x banshee overtones)
    harmonicResonance: {
      orders: [2.0, 4.0, 8.0, 12.0],
      gains: [0.18, 0.48, 0.36, 0.24],
      level: 0.36,
      rpmCurveExp: 1.45,
      brightness: 0.95,
    },
    drive: 3.55,
    turboWhine: 0,
    exhaustCrack: 0.96,
    overrunToneHz: 680,
    overrunRate: 1.35,
  },

  /**
   * HellcatV8 — Dodge / SRT 6.2L Supercharged HEMI V8 ("Hellcat")
   * Acoustic signature:
   *  - Authentic Chrysler HEMI firing order: 1-8-4-3-6-5-7-2
   *    Bank L (odd 1,3,5,7): 0°, 270°, 450°, 540° | Bank R (even 2,4,6,8): 90°, 180°, 360°, 630°
   *    -> Unmistakable deep American cross-plane V8 lope & chest-rattling low-end thunder
   *  - 2.4L IHI Twin-Screw Supercharger (2.36:1 pulley, 3x5 lobes -> ~11.8x crank order)
   *    -> Iconic piercing "Hellcat Whine" jet-like scream soaring directly over the V8 rumble under throttle!
   */
  HellcatV8: {
    name: 'Hellcat 6.2L Supercharged HEMI V8',
    orders: [1.5, 2.0, 4.0, 6.0],
    gains: [0.34, 0.54, 0.64, 0.26],
    waveType: 'v8_muscle',
    detuneCents: [-9, -3, 5, -6],
    // True HEMI 1-8-4-3-6-5-7-2 bank sequence across 720° crank
    firingAnglesDeg: [0, 90, 180, 270, 360, 450, 540, 630],
    firingBanks: [0, 1, 1, 0, 1, 0, 0, 1],
    pulseWidthDeg: 54,
    pulseSharpness: 1.55,
    rotaryMode: false,
    // Deep, wide dual-pipe muscle car headers & long tailpipes for massive low-end rumble
    bankDelayMsA: 3.05,
    bankDelayMsB: 3.92,
    tailDelayMs: 6.75,
    pipeFeedback: 0.44,
    intakeLevel: 0.54,
    subBassGain: 0.72,
    formants: [
      { freqBase: 195, freqRpm: 540, q: 1.75, gain: 0.88 },
      { freqBase: 920, freqRpm: 1420, q: 2.2, gain: 0.58 },
    ],
    // 3rd formant: raw OHV exhaust rasp & supercharger plenum presence
    formant3: { freqBase: 2450, freqRpm: 1850, q: 2.0, gain: 0.32 },
    // Heavy cross-plane HEMI sub-harmonic rumble (1.5x/2.0x muscle throb + 4.0x V8 roar)
    harmonicResonance: {
      orders: [1.5, 2.0, 4.0, 6.0],
      gains: [0.24, 0.34, 0.36, 0.14],
      level: 0.18,
      rpmCurveExp: 0.85,
      brightness: 0.42,
    },
    // Signature Hellcat 2.4L Twin-Screw Supercharger scream!
    scOrderRatio: 11.8, // 2.36x pulley * 5-lobe screw -> ~1,180 Hz fundamental + 2,360 Hz 2nd @ 6,000 rpm
    scWhineGain: 2.75,  // Unmistakable piercing Hellcat whine slicing above the 6.2L V8 thunder
    scHarmonicMix: 0.62,
    scAirRush: 0.55,
    drive: 3.25,
    rotaryBrap: 0,
    turboWhine: 0,
    exhaustCrack: 0.68,
    overrunToneHz: 340,
    overrunRate: 1.0,
  },

  /**
   * M159 — Mercedes-AMG M159 (SLS AMG, 6.2L 90° DOHC Cross-Plane V8 NA)
   * Acoustic signature:
   *  - Authentic AMG M159 firing order: 1-5-4-2-6-3-7-8
   *    Bank R (1,2,3,4 -> 0): 0°, 180°, 270°, 450° | Bank L (5,6,7,8 -> 1): 90°, 360°, 540°, 630°
   *  - High-revving DOHC dry-sump 6.2L NA V8 -> drier, sharper, tearing "AMG Thunder / Bark"
   *  - Tight X-pipe manifold reflection gives ferocious metallic crackle on upshifts & deep shotgun overrun burble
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
    pulseWidthDeg: 41,
    pulseSharpness: 2.32,
    rotaryMode: false,
    // AMG tuned unequal-pulse headers into tight X-pipe -> ferocious ripping metallic bark!
    bankDelayMsA: 2.24,
    bankDelayMsB: 2.96,
    tailDelayMs: 4.82,
    pipeFeedback: 0.50,
    intakeLevel: 0.64,
    subBassGain: 0.64,
    formants: [
      { freqBase: 280, freqRpm: 780, q: 2.05, gain: 0.90 },
      { freqBase: 1280, freqRpm: 1920, q: 2.75, gain: 0.74 },
    ],
    // 3rd formant: AMG signature dry tearing metallic edge ("Bari-Bari" roar @ 2.7–4.8 kHz)
    formant3: { freqBase: 2750, freqRpm: 2150, q: 2.6, gain: 0.52 },
    // AMG cross-plane thunder + brassy DOHC V8 upper roar (2.0x + 3.0x ripping edge + 4.0x + 8.0x)
    harmonicResonance: {
      orders: [2.0, 3.0, 4.0, 8.0],
      gains: [0.28, 0.24, 0.42, 0.22],
      level: 0.24,
      rpmCurveExp: 1.12,
      brightness: 0.72,
    },
    drive: 3.38,
    rotaryBrap: 0,
    turboWhine: 0,
    exhaustCrack: 0.92,
    overrunToneHz: 410,
    overrunRate: 1.45,
  },
};
