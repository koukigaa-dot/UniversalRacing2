/**
 * AcousticImpulseResponses — Procedural Physical Impulse Response (IR) Generator
 *
 * Synthesizes realistic, zero-asset stereo impulse responses at the active AudioContext sampleRate:
 *  1. Exhaust Pipe / Muffler Metal Body & Asphalt Ground-Bounce IRs (5 material/architecture presets):
 *     - 'titanium_scream' : Thin-wall titanium headers & muffler (Lexus LFA 1LR, F1 V10/V12, GT3 F6)
 *     - 'titanium_race'   : Straight-pipe race Inconel/titanium exhaust (Mazda 787B R26B, 4-Rotor)
 *     - 'muscle_deep'     : Large-diameter American muscle dual exhaust (Dodge Hellcat V8, V8, W16, I14)
 *     - 'amg_bark'        : Thick-wall stainless X-pipe AMG thunder resonator (Mercedes-AMG M159)
 *     - 'sport_balanced'  : Classic stainless sport exhaust & street muffler (I3/I4/I6/F4/V6)
 *  2. Trackside Open-Air & Pit-Wall Early-Reflection Space IR (~190 ms):
 *     - Simulates asphalt, guardrails, pit wall, and grandstand acoustic reflections for real circuit air!
 *  3. Circuit-Wide Acoustic Space Reverb IRs (1.35s .. 2.05s, terrain-specific):
 *     - 'valley_forest' : Mountain / forested circuits (Suzuka, Spa, Nürburgring, Autopolis, Bathurst, SUGO, etc.)
 *       featuring distant hillside echoes (240–650 ms) & lush natural outdoor decay
 *     - 'stadium_bowl'  : Grandstand & stadium-ringed GP circuits (Fuji, Monza, Silverstone, Daytona, Yas Marina, etc.)
 *       featuring bold concrete grandstand flutter & sweeping open-stadium roar tail
 *     - 'open_club'     : Open flat / desert circuits (Tsukuba, Willow Springs, Okayama, Route 20, etc.)
 *       featuring crisp dry open-air reflections & clean pit-building slapback
 *  4. Close Concrete Wall / Pit-Lane / Grandstand Slapback Reflection IR (~95 ms):
 *     - Dynamically boosted when blasting past pit walls, concrete barriers, banked SAFER walls, or main grandstands!
 */

function createSeededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s = s >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

/**
 * Generates a short physical exhaust muffler + asphalt ground-bounce stereo IR buffer.
 * Combines:
 *  - Metallic pipe eigenmodes (damped resonant modal partials specific to titanium/steel/muscle chambers)
 *  - High-density early internal baffle & collector reflections (1.2 ms .. 18 ms)
 *  - Asphalt ground-plane specular bounce (~1.7–2.9 ms with left/right stereo path offset)
 *  - Frequency-shaped diffuse tail representing hot gas & rear diffuser dispersion
 */
export function buildExhaustIrData(presetId, sampleRate = 48000) {
  const presets = {
    titanium_scream: {
      seed: 0x1a2b3c4d,
      durationMs: 38,
      modes: [
        { hz: 490, decayMs: 14, amp: 0.24 },
        { hz: 1180, decayMs: 16, amp: 0.34 },
        { hz: 2320, decayMs: 18, amp: 0.42 },
        { hz: 3840, decayMs: 15, amp: 0.36 },
        { hz: 5580, decayMs: 11, amp: 0.26 },
        { hz: 7450, decayMs: 8, amp: 0.14 },
      ],
      taps: [
        [1.15, 0.42, 0.34], [1.85, -0.36, -0.44], [2.75, 0.32, 0.28], [4.10, -0.26, -0.21],
        [5.85, 0.22, 0.27], [7.90, -0.18, -0.15], [10.4, 0.14, 0.17], [13.8, -0.11, -0.09],
        [17.6, 0.08, 0.10], [22.4, -0.06, -0.05],
      ],
      tailAmp: 0.18,
      tailDecayMs: 12.5,
      lpAlpha: 0.72, // bright thin-wall titanium reflection
    },
    titanium_race: {
      seed: 0x787b26b1,
      durationMs: 34,
      modes: [
        { hz: 680, decayMs: 12, amp: 0.24 },
        { hz: 1540, decayMs: 15, amp: 0.38 },
        { hz: 2880, decayMs: 16, amp: 0.46 },
        { hz: 4480, decayMs: 14, amp: 0.40 },
        { hz: 6600, decayMs: 10, amp: 0.26 },
      ],
      taps: [
        [0.95, 0.48, 0.40], [1.62, -0.42, -0.49], [2.45, 0.36, 0.31], [3.65, -0.30, -0.25],
        [5.20, 0.24, 0.28], [7.15, -0.18, -0.16], [9.80, 0.14, 0.16], [13.2, -0.10, -0.09],
        [17.5, 0.07, 0.08],
      ],
      tailAmp: 0.22,
      tailDecayMs: 11.0,
      lpAlpha: 0.78, // razor-bright straight-pipe racing metallic ring
    },
    muscle_deep: {
      seed: 0x6200c707,
      durationMs: 48,
      modes: [
        { hz: 82, decayMs: 26, amp: 0.46 },
        { hz: 174, decayMs: 22, amp: 0.42 },
        { hz: 355, decayMs: 17, amp: 0.34 },
        { hz: 760, decayMs: 13, amp: 0.26 },
        { hz: 1480, decayMs: 10, amp: 0.18 },
        { hz: 2750, decayMs: 7, amp: 0.10 },
      ],
      taps: [
        [1.55, 0.46, 0.36], [2.48, -0.38, -0.48], [3.95, 0.34, 0.28], [6.10, -0.28, -0.24],
        [8.85, 0.23, 0.26], [12.4, -0.18, -0.15], [16.9, 0.14, 0.16], [22.8, -0.10, -0.08],
        [29.5, 0.07, 0.06],
      ],
      tailAmp: 0.20,
      tailDecayMs: 16.5,
      lpAlpha: 0.46, // warm thick-walled muscle chamber
    },
    amg_bark: {
      seed: 0x0159a362,
      durationMs: 44,
      modes: [
        { hz: 118, decayMs: 21, amp: 0.38 },
        { hz: 295, decayMs: 18, amp: 0.40 },
        { hz: 685, decayMs: 15, amp: 0.38 },
        { hz: 1460, decayMs: 14, amp: 0.36 },
        { hz: 2880, decayMs: 12, amp: 0.30 },
        { hz: 4650, decayMs: 8, amp: 0.18 },
      ],
      taps: [
        [1.25, 0.48, 0.36], [2.15, -0.44, -0.50], [3.40, 0.38, 0.30], [5.15, -0.30, -0.24],
        [7.45, 0.25, 0.29], [10.6, -0.19, -0.16], [14.5, 0.15, 0.17], [19.4, -0.10, -0.09],
        [25.2, 0.07, 0.06],
      ],
      tailAmp: 0.22,
      tailDecayMs: 14.0,
      lpAlpha: 0.64, // dry crisp tearing AMG stainless steel crackle
    },
    sport_balanced: {
      seed: 0x504077aa,
      durationMs: 40,
      modes: [
        { hz: 145, decayMs: 19, amp: 0.34 },
        { hz: 410, decayMs: 16, amp: 0.34 },
        { hz: 1080, decayMs: 14, amp: 0.32 },
        { hz: 2350, decayMs: 12, amp: 0.26 },
        { hz: 4100, decayMs: 9, amp: 0.16 },
      ],
      taps: [
        [1.30, 0.44, 0.36], [2.10, -0.38, -0.44], [3.35, 0.32, 0.26], [5.10, -0.25, -0.21],
        [7.60, 0.20, 0.23], [11.0, -0.15, -0.13], [15.4, 0.11, 0.12], [20.8, -0.07, -0.06],
      ],
      tailAmp: 0.19,
      tailDecayMs: 13.0,
      lpAlpha: 0.58,
    },
  };

  const cfg = presets[presetId] || presets.sport_balanced;
  const len = Math.max(256, Math.round((cfg.durationMs * 0.001) * sampleRate));
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  const rand = createSeededRng(cfg.seed);

  // Subtle direct-arrival anchor
  left[0] = 0.28;
  right[0] = 0.28;

  // 1. Discrete early baffle / collector / asphalt specular reflection taps
  for (const [ms, ampL, ampR] of cfg.taps) {
    const idxL = Math.min(len - 2, Math.max(1, Math.round(ms * 0.001 * sampleRate)));
    const idxR = Math.min(len - 2, Math.max(1, Math.round((ms * 1.07 + 0.18) * 0.001 * sampleRate)));
    left[idxL] += ampL;
    right[idxR] += ampR;
  }

  // 2. Physical metallic exhaust pipe eigenmodes (damped resonant shell vibrations)
  const twoPi = Math.PI * 2;
  for (let mIdx = 0; mIdx < cfg.modes.length; mIdx++) {
    const m = cfg.modes[mIdx];
    const omegaL = (twoPi * m.hz) / sampleRate;
    const omegaR = (twoPi * m.hz * (1 + (mIdx % 2 === 0 ? 0.011 : -0.009))) / sampleRate;
    const decaySamples = Math.max(10, (m.decayMs * 0.001) * sampleRate);
    const startIdx = Math.round((0.8 + mIdx * 0.35) * 0.001 * sampleRate);
    const phaseOffsetR = (mIdx * 0.73) % twoPi;
    for (let i = startIdx; i < len; i++) {
      const k = i - startIdx;
      const env = Math.exp(-k / decaySamples) * m.amp * 0.16;
      left[i] += Math.sin(k * omegaL) * env;
      right[i] += Math.sin(k * omegaR + phaseOffsetR) * env;
    }
  }

  // 3. Diffuse micro-reflection tail (hot exhaust gas cavity + diffuser scattering)
  const tailDecaySamples = Math.max(16, (cfg.tailDecayMs * 0.001) * sampleRate);
  let lpL = 0;
  let lpR = 0;
  const a = cfg.lpAlpha;
  for (let i = 1; i < len; i++) {
    const env = Math.exp(-i / tailDecaySamples) * cfg.tailAmp;
    lpL += (rand() - lpL) * a;
    lpR += (rand() - lpR) * a;
    left[i] += lpL * env;
    right[i] += lpR * env;
  }

  // Energy-normalized gain so all IR presets sit at identical perceived loudness without clipping
  let energy = 0;
  for (let i = 0; i < len; i++) {
    energy += 0.5 * (left[i] * left[i] + right[i] * right[i]);
  }
  const norm = 0.88 / Math.max(0.15, Math.sqrt(energy));
  for (let i = 0; i < len; i++) {
    left[i] *= norm;
    right[i] *= norm;
  }

  return { left, right, length: len };
}

/**
 * Generates an open-air circuit trackside & pit-wall reflection stereo IR (~195 ms).
 * Gives authentic motorsport air, guardrail slapback, and distant grandstand resonance!
 */
export function buildTrackSpaceIrData(sampleRate = 48000) {
  const durationSec = 0.195;
  const len = Math.max(1024, Math.round(durationSec * sampleRate));
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  const rand = createSeededRng(0x20265a7e);

  // Early reflections from track asphalt, near concrete wall, pit-wall, and opposite barrier
  const wallTaps = [
    [6.5, 0.32, 0.24], [11.8, -0.26, -0.34], [18.4, 0.24, 0.19], [26.2, -0.20, -0.25],
    [35.8, 0.18, 0.21], [47.5, -0.15, -0.13], [61.0, 0.12, 0.14], [78.5, -0.09, -0.10],
    [98.0, 0.07, 0.06], [122.0, -0.05, -0.05],
  ];
  for (const [ms, gL, gR] of wallTaps) {
    const iL = Math.min(len - 2, Math.round(ms * 0.001 * sampleRate));
    const iR = Math.min(len - 2, Math.round((ms + 1.4) * 0.001 * sampleRate));
    left[iL] += gL;
    right[iR] += gR;
  }

  // Air-damped open-circuit diffuse wash (progressively darker over time due to air absorption)
  let lpL = 0;
  let lpR = 0;
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const attack = Math.min(1, i / (0.006 * sampleRate));
    const decay = Math.exp(-t * 4.6) * attack;
    const cutoffAlpha = 0.42 * (1 - t * 0.68);
    lpL += (rand() - lpL) * cutoffAlpha;
    lpR += (rand() - lpR) * cutoffAlpha;
    left[i] += lpL * decay * 0.26;
    right[i] += lpR * decay * 0.26;
  }

  let energy = 0;
  for (let i = 0; i < len; i++) {
    energy += 0.5 * (left[i] * left[i] + right[i] * right[i]);
  }
  const norm = 0.72 / Math.max(0.15, Math.sqrt(energy));
  for (let i = 0; i < len; i++) {
    left[i] *= norm;
    right[i] *= norm;
  }

  return { left, right, length: len };
}

/**
 * Generates a close-range concrete Pit Wall / Grandstand / Barrier slapback stereo IR (~95 ms).
 * Creates the unmistakable crisp "concrete bounce" when blasting down a pit straight or hugging a wall!
 */
export function buildWallReflectionIrData(sampleRate = 48000) {
  const durationSec = 0.098;
  const len = Math.max(1024, Math.round(durationSec * sampleRate));
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  const rand = createSeededRng(0x9a11c0de);

  // Distinct concrete flutter-echo taps between pit wall (left/right) and main grandstand opposite
  const flutterTaps = [
    [7.2, 0.52, 0.24], [11.5, 0.26, 0.50], [16.8, -0.40, -0.28], [23.4, -0.24, -0.38],
    [31.2, 0.32, 0.25], [40.5, -0.22, -0.28], [52.0, 0.18, 0.16], [65.5, -0.13, -0.14],
    [81.0, 0.09, 0.08],
  ];
  for (const [ms, gL, gR] of flutterTaps) {
    const iL = Math.min(len - 2, Math.max(1, Math.round(ms * 0.001 * sampleRate)));
    const iR = Math.min(len - 2, Math.max(1, Math.round((ms + 0.9) * 0.001 * sampleRate)));
    left[iL] += gL;
    right[iR] += gR;
  }

  // Hard concrete specular diffusion (band-shaped so it sounds like crisp outdoor stone/concrete, never muddy)
  let lpL = 0;
  let lpR = 0;
  let hpStateL = 0;
  let hpStateR = 0;
  for (let i = 1; i < len; i++) {
    const t = i / len;
    const attack = Math.min(1, i / (0.005 * sampleRate));
    const decay = Math.exp(-t * 4.4) * attack;
    lpL += (rand() - lpL) * 0.52;
    lpR += (rand() - lpR) * 0.52;
    hpStateL += (lpL - hpStateL) * 0.05;
    hpStateR += (lpR - hpStateR) * 0.05;
    left[i] += (lpL - hpStateL) * decay * 0.26;
    right[i] += (lpR - hpStateR) * decay * 0.26;
  }

  let energy = 0;
  for (let i = 0; i < len; i++) {
    energy += 0.5 * (left[i] * left[i] + right[i] * right[i]);
  }
  const norm = 0.84 / Math.max(0.15, Math.sqrt(energy));
  for (let i = 0; i < len; i++) {
    left[i] *= norm;
    right[i] *= norm;
  }
  return { left, right, length: len };
}

/**
 * Generates a rich, sweeping, terrain-specific Circuit-Wide Stereo Reverb & Distant Echo IR (1.35s – 2.05s).
 * Designed specifically for motorsport engines echoing across stands, trees, hills, and valleys:
 *  - Pre-delay (~16–28 ms) keeps the dry car punchy and separated from the huge circuit air!
 *  - Discrete stereo distant-structure / hillside / grandstand echo clusters (90 ms .. 720 ms)
 *  - Time-varying atmospheric air-absorption lowpass (bright initial slap -> warm sweeping far-field tail!)
 *  - Clean built-in highpass (~200 Hz) so the huge outdoor echo never turns into muddy indoor bass boom.
 */
export function buildCircuitReverbIrData(acousticStyle = 'stadium_bowl', sampleRate = 48000) {
  const styles = {
    valley_forest: {
      seed: 0x50a50204,
      durationSec: 2.15,
      preDelayMs: 22,
      decayRate: 2.45,
      // Distant valley ridges, forest treeline & opposite-side hills -> iconic Suzuka / Spa / Nordschleife echo!
      echoes: [
        [34, 0.34, 0.22], [58, -0.26, -0.36], [96, 0.30, 0.20], [148, -0.22, -0.32],
        [215, 0.28, 0.18], [295, -0.20, -0.29], [388, 0.24, 0.17], [492, -0.17, -0.23],
        [615, 0.17, 0.13], [760, -0.12, -0.14], [940, 0.09, 0.08],
      ],
      tailAmp: 0.38,
      startLpAlpha: 0.48,
      endLpAlpha: 0.09,
    },
    stadium_bowl: {
      seed: 0x057ad100,
      durationSec: 1.75,
      preDelayMs: 16,
      decayRate: 2.85,
      // Grandstand roof, pit complex, opposite bowl stands -> Fuji / Monza / Daytona / Silverstone stadium roar!
      echoes: [
        [24, 0.42, 0.30], [42, -0.32, -0.44], [68, 0.36, 0.26], [105, -0.28, -0.34],
        [152, 0.28, 0.22], [212, -0.22, -0.27], [285, 0.22, 0.18], [375, -0.16, -0.18],
        [485, 0.13, 0.11], [620, -0.09, -0.08],
      ],
      tailAmp: 0.40,
      startLpAlpha: 0.56,
      endLpAlpha: 0.12,
    },
    open_club: {
      seed: 0x09e4c10b,
      durationSec: 1.45,
      preDelayMs: 18,
      decayRate: 3.30,
      // Open plains / desert / pit paddock structures -> Tsukuba / Willow Springs / Okayama / Route 20 crisp open air
      echoes: [
        [28, 0.36, 0.24], [52, -0.24, -0.34], [88, 0.26, 0.18], [136, -0.19, -0.25],
        [198, 0.20, 0.15], [278, -0.15, -0.18], [380, 0.12, 0.10],
      ],
      tailAmp: 0.34,
      startLpAlpha: 0.52,
      endLpAlpha: 0.11,
    },
  };

  const cfg = styles[acousticStyle] || styles.stadium_bowl;
  const len = Math.max(4096, Math.round(cfg.durationSec * sampleRate));
  const preDelaySamples = Math.round(cfg.preDelayMs * 0.001 * sampleRate);
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  const rand = createSeededRng(cfg.seed);

  // 1. Broadened distant echo clusters (each distant hillside/stand reflection is a slightly smeared burst, not a hard click!)
  for (const [ms, gL, gR] of cfg.echoes) {
    const baseIdx = Math.round(ms * 0.001 * sampleRate);
    const smearLen = Math.round((4.5 + ms * 0.025) * 0.001 * sampleRate);
    let smLpL = 0;
    let smLpR = 0;
    const smAlpha = Math.max(0.14, 0.45 - ms * 0.00045);
    for (let k = 0; k < smearLen; k++) {
      const idxL = baseIdx + k;
      const idxR = baseIdx + k + Math.round(0.0022 * sampleRate);
      const win = Math.sin((k / Math.max(1, smearLen - 1)) * Math.PI);
      smLpL += (rand() - smLpL) * smAlpha;
      smLpR += (rand() - smLpR) * smAlpha;
      if (idxL < len) left[idxL] += (win * 0.35 + smLpL * win * 0.85) * gL * 0.22;
      if (idxR < len) right[idxR] += (win * 0.35 + smLpR * win * 0.85) * gR * 0.22;
    }
  }

  // 2. Lush open-air stereo diffuse reverb tail with progressive atmospheric air-absorption damping
  let lpL1 = 0;
  let lpL2 = 0;
  let lpR1 = 0;
  let lpR2 = 0;
  let hpL = 0;
  let hpR = 0;
  const fadeSamples = Math.round(0.035 * sampleRate);
  const endFadeSamples = Math.round(0.12 * sampleRate);

  for (let i = preDelaySamples; i < len; i++) {
    const k = i - preDelaySamples;
    const t = k / Math.max(1, len - preDelaySamples);
    const attack = Math.min(1, k / fadeSamples);
    const tailOut = i > len - endFadeSamples ? (len - i) / endFadeSamples : 1;
    // Dual-slope natural outdoor decay (strong initial ambience + long lingering hillside air!)
    const decay = (0.58 * Math.exp(-t * cfg.decayRate) + 0.42 * Math.exp(-t * cfg.decayRate * 0.42)) * attack * tailOut;

    const alpha = cfg.endLpAlpha + (cfg.startLpAlpha - cfg.endLpAlpha) * Math.exp(-t * 2.8);
    // Two cascaded 1-pole lowpasses create realistic atmospheric high-frequency air attenuation
    lpL1 += (rand() - lpL1) * alpha;
    lpL2 += (lpL1 - lpL2) * alpha;
    lpR1 += (rand() - lpR1) * alpha;
    lpR2 += (lpR1 - lpR2) * alpha;

    // Gentle highpass (~210 Hz) keeps sub-bass clean & punchy while mids/highs soar across the circuit!
    hpL += (lpL2 - hpL) * 0.028;
    hpR += (lpR2 - hpR) * 0.028;

    left[i] += (lpL2 - hpL) * decay * cfg.tailAmp;
    right[i] += (lpR2 - hpR) * decay * cfg.tailAmp;
  }

  // RMS energy normalization so all circuit terrains sit at consistent, natural loudness
  let energy = 0;
  for (let i = 0; i < len; i++) {
    energy += 0.5 * (left[i] * left[i] + right[i] * right[i]);
  }
  const norm = 0.92 / Math.max(0.15, Math.sqrt(energy));
  for (let i = 0; i < len; i++) {
    left[i] *= norm;
    right[i] *= norm;
  }

  return { left, right, length: len };
}

export function resolveCircuitAcousticStyle(circuitId) {
  const valleyForest = new Set([
    'suzuka', 'spa', 'nurburgring', 'autopolis', 'bathurst',
    'sugo', 'laguna_seca', 'watkins_glen', 'road_atlanta', 'motegi', 'sarthe',
  ]);
  const openClub = new Set([
    'tsukuba', 'okayama', 'brands_hatch', 'willow_springs', 'route20',
  ]);
  if (valleyForest.has(circuitId)) return 'valley_forest';
  if (openClub.has(circuitId)) return 'open_club';
  return 'stadium_bowl';
}

export function createAudioBufferFromIr(audioCtx, irData) {
  const buf = audioCtx.createBuffer(2, irData.length, audioCtx.sampleRate);
  buf.getChannelData(0).set(irData.left);
  buf.getChannelData(1).set(irData.right);
  return buf;
}
