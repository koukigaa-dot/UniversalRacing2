/**
 * Universal Racing 2 — Physical Modeling Combustion & Exhaust Waveguide AudioWorkletProcessor
 *
 * Synthesizes realistic motorsport engine audio at audio-sample rate (44.1 / 48 kHz) with zero external audio files:
 *  1. Cycle-accurate 720° crankshaft integrator firing discrete per-cylinder combustion pressure pulses
 *     with authentic uneven firing intervals (Cross-plane V8, Boxer F4, I3, V10, V12, W16, W24, 2R/4R Wankel)
 *  2. Stochastic cycle-to-cycle combustion pressure & ignition micro-jitter + per-cylinder timbre variance
 *  3. Dual-bank exhaust manifold delay lines -> Main tailpipe waveguide resonator -> Helmholtz exhaust body filter
 *  4. Throttle-reactive intake plenum / ITB induction bark & turbulent exhaust gas noise
 *  5. Authentic per-cylinder ignition-cut rev limiter & hot-exhaust overrun burble / crackle / pop
 *  6. Turbocharger spool-inertia whine + lift-off blow-off flutter, racing straight-cut gearbox whine,
 *     and active rear suction fan turbine (X2014 Fan Car)
 */

const TWO_PI = Math.PI * 2;
const MAX_CYLINDERS = 24;
const MAX_DELAY_SAMPLES = 2048; // ~42ms at 48kHz, plenty for all exhaust pipes

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function fastTanh(x) {
  if (x > 3.5) return 1;
  if (x < -3.5) return -1;
  const x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
}

/**
 * Lightweight 2-pole State Variable Filter (SVF) for zero-allocation sample-rate resonant formants.
 */
class SVFilter {
  constructor() {
    this.ic1eq = 0;
    this.ic2eq = 0;
    this.a1 = 0;
    this.a2 = 0;
    this.a3 = 0;
    this.k = 1;
  }

  setParams(freqHz, q, sr) {
    const fc = clamp(freqHz, 25, sr * 0.42);
    const Q = clamp(q, 0.45, 12.0);
    const g = Math.tan((Math.PI * fc) / sr);
    this.k = 1 / Q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  processBP(v0) {
    const v3 = v0 - this.ic2eq;
    const v1 = this.a1 * this.ic1eq + this.a2 * v3;
    const v2 = this.ic2eq + this.a2 * this.ic1eq + this.a3 * v3;
    this.ic1eq = 2 * v1 - this.ic1eq;
    this.ic2eq = 2 * v2 - this.ic2eq;
    return v1 * this.k; // normalized bandpass peak ~1
  }

  processLP(v0) {
    const v3 = v0 - this.ic2eq;
    const v1 = this.a1 * this.ic1eq + this.a2 * v3;
    const v2 = this.ic2eq + this.a2 * this.ic1eq + this.a3 * v3;
    this.ic1eq = 2 * v1 - this.ic1eq;
    this.ic2eq = 2 * v2 - this.ic2eq;
    return v2;
  }
}

/**
 * Interpolated Fractional Delay Line (for Exhaust Runner / Tailpipe Waveguide Modeling).
 */
class DelayLine {
  constructor(size = MAX_DELAY_SAMPLES) {
    this.size = size;
    this.mask = size - 1;
    this.buf = new Float32Array(size);
    this.idx = 0;
  }

  write(sample) {
    this.buf[this.idx] = sample;
    this.idx = (this.idx + 1) & this.mask;
  }

  readFrac(delaySamples) {
    const d = clamp(delaySamples, 1, this.size - 3);
    const readPos = this.idx - d;
    const i0 = Math.floor(readPos);
    const frac = readPos - i0;
    const a = this.buf[(i0 + this.size) & this.mask];
    const b = this.buf[(i0 - 1 + this.size) & this.mask];
    return a + (b - a) * frac;
  }
}

export class EngineWorkletCore {
  constructor(sampleRate) {
    this.sr = sampleRate || 48000;
    this.invSr = 1 / this.sr;

    // Fast deterministic-seeding xorshift PRNG (zero GC)
    this.rngState = 0x13579bdf;

    // Smoothed live telemetry state
    this.rpm = 1000;
    this.targetRpm = 1000;
    this.idleRpm = 1000;
    this.revLimit = 9000;
    this.throttle = 0;
    this.targetThrottle = 0;
    this.speedKmh = 0;
    this.targetSpeedKmh = 0;
    this.gear = 1;
    this.gearboxWhineAmt = 0;
    this.fanSuctionAmt = 0;
    // Aspiration acoustics: 0 = NA, 1 = TB (turbo), 2 = SC (supercharger)
    this.aspirationMode = 0;
    this.turboSize = 1; // 0 = low, 1 = mid, 2 = high
    this.targetBoostBar = 0;
    this.liveBoostBar = 0;
    this.maxBoostBar = 0;
    // Physical acoustic Doppler pitch multiplier (c + v_listener) / (c - v_source)
    this.targetDoppler = 1.0;
    this.dopplerRatio = 1.0;

    // 720-degree 4-stroke cycle phase [0..1) representing 2 crank revolutions
    this.cyclePhase = 0;
    this.prevCyclePhase = 0;

    // Engine acoustic profile parameters (updated via message port)
    this.cylCount = 8;
    this.firingPhases = new Float32Array(MAX_CYLINDERS); // [0..1) within 720°
    this.firingBanks = new Uint8Array(MAX_CYLINDERS);    // 0 = Left bank, 1 = Right bank
    this.cylGainVar = new Float32Array(MAX_CYLINDERS);   // fixed subtle per-cylinder variance
    this.cylPulseEnv = new Float32Array(MAX_CYLINDERS);  // active blowdown pulse amplitude
    this.cylPulseAge = new Float32Array(MAX_CYLINDERS);  // phase since firing trigger
    this.cylPulseAmp = new Float32Array(MAX_CYLINDERS);  // randomized peak amplitude per firing
    this.cylPulseSharp = new Float32Array(MAX_CYLINDERS);

    this.pulseWidthDeg = 46;     // exhaust blowdown width in crank degrees
    this.pulseSharpness = 1.6;   // >1 = sharper metallic attack (V10/rotary)
    this.rotaryMode = false;
    this.rotaryBrap = 0;
    this.bankDelayMsA = 2.4;
    this.bankDelayMsB = 2.9;
    this.tailDelayMs = 5.2;
    this.pipeFeedback = 0.42;
    this.drive = 2.6;
    this.intakeLevel = 0.45;
    this.exhaustCrack = 0.55;
    this.turboWhine = 0.0;
    this.formant1Base = 300;
    this.formant1Rpm = 700;
    this.formant1Q = 2.0;
    this.formant1Gain = 0.75;
    this.formant2Base = 1100;
    this.formant2Rpm = 1700;
    this.formant2Q = 2.5;
    this.formant2Gain = 0.55;
    this.formant3Enabled = false;
    this.formant3Base = 3200;
    this.formant3Rpm = 2400;
    this.formant3Q = 2.8;
    this.formant3Gain = 0;
    this.subBassGain = 0.48;
    this.crackleIntensity = 0.55;
    this.brapStyle = 'standard';
    this.brapCutoffRpm = 3400;
    this.brapCycleAmp = 1.0;
    this.overrunToneHz = 380;
    this.overrunRate = 1.0;

    // Harmonic standing-wave tube resonator (for musical V10 5th+7.5th+10th / 4-Rotor / AMG bark)
    this.harmonicLevel = 0;
    this.harmonicRpmExp = 1.25;
    this.harmonicBrightness = 0.75;
    this.harmonicCount = 0;
    this.harmonicOrders = new Float32Array(4);
    this.harmonicGains = new Float32Array(4);
    this.harmonicPhases = new Float32Array(4);

    // Profile-tunable supercharger whine acoustics (e.g. Hellcat 2.4L twin-screw scream)
    this.scOrderRatio = 14.5;
    this.scWhineGain = 1.0;
    this.scHarmonicMix = 0.30;
    this.scAirRush = 0.08;

    // Acoustic waveguides (exhaust runners + main tailpipe + short asphalt reflection)
    this.pipeA = new DelayLine(2048);
    this.pipeB = new DelayLine(2048);
    this.tailPipe = new DelayLine(2048);
    this.asphaltDelayL = new DelayLine(512);
    this.asphaltDelayR = new DelayLine(512);

    // One-pole pipe damping states & DC blockers
    this.pipeADamp = 0;
    this.pipeBDamp = 0;
    this.tailDamp = 0;
    this.dcPrevInL = 0;
    this.dcPrevOutL = 0;
    this.dcPrevInR = 0;
    this.dcPrevOutR = 0;

    // Resonant manifold & intake filters
    this.svfBody = new SVFilter();
    this.svfFormant1 = new SVFilter();
    this.svfFormant2 = new SVFilter();
    this.svfFormant3 = new SVFilter();
    this.svfIntake = new SVFilter();
    this.svfNoise = new SVFilter();
    this.svfOverrun = new SVFilter();
    this.svfFan = new SVFilter();
    this.svfBov = new SVFilter();
    this.svfSc = new SVFilter();

    // Sub-harmonic crank pressure oscillator (adds realistic physical chest thump without organ buzz)
    this.crankSubPhase = 0;
    this.brapLfoPhase = 0;
    this.dieselKnockEnv = 0;
    this.dieselKnockPhase = 0;

    // Rev-limiter ignition-cut counter
    this.revCutActive = false;
    this.revCutTimer = 0;
    this.cutCylMask = 0;

    // Overrun exhaust burble / pop state
    this.prevThrottleSlow = 0;
    this.overrunEnergy = 0;
    this.popEnv = 0;
    this.popDecay = 0.996;
    this.popCooldown = 0;

    // Turbo spool inertia & BOV flutter state
    this.turboBoost = 0;
    this.turboPhase = 0;
    this.bovEnv = 0;
    this.bovFlutterPhase = 0;

    // Mechanical Supercharger twin-lobe / twin-screw rotor whine phases (crank-RPM locked!)
    this.scPhase1 = 0;
    this.scPhase2 = 0;
    this.scPhase3 = 0;
    this.scSubPhase = 0;

    // Racing straight-cut gearbox whine & X2014 suction fan phases
    this.gearWhinePhase = 0;
    this.gearWhinePhase2 = 0;
    this.fanPhase1 = 0;
    this.fanPhase2 = 0;

    // Shift pop impulse trigger from main thread
    this.shiftPopEnv = 0;
    this.shiftThumpEnv = 0;
    this.shiftThumpPhase = 0;

    this._filterUpdateCounter = 0;

    // Load default V8 profile
    this.applyProfile(null);
  }

  _rand() {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return (this.rngState / 4294967296) * 2 - 1; // [-1, 1]
  }

  _rand01() {
    return this._rand() * 0.5 + 0.5;
  }

  applyProfile(cfg) {
    const p = cfg || {};
    const angles = Array.isArray(p.firingAnglesDeg) && p.firingAnglesDeg.length > 0
      ? p.firingAnglesDeg
      : [0, 90, 180, 270, 360, 450, 540, 630];
    const banks = Array.isArray(p.firingBanks) && p.firingBanks.length === angles.length
      ? p.firingBanks
      : angles.map((_, i) => i & 1);

    this.cylCount = Math.min(MAX_CYLINDERS, angles.length);
    for (let i = 0; i < this.cylCount; i++) {
      this.firingPhases[i] = ((angles[i] % 720) + 720) % 720 / 720;
      this.firingBanks[i] = banks[i] ? 1 : 0;
      // Deterministic organic per-cylinder acoustic variance (±7%)
      const hash = Math.sin((i + 1) * 12.9898 + this.cylCount * 78.233) * 43758.5453;
      const frac = hash - Math.floor(hash);
      this.cylGainVar[i] = 0.92 + frac * 0.16;
      this.cylPulseEnv[i] = 0;
      this.cylPulseAge[i] = 10;
    }

    this.pulseWidthDeg = p.pulseWidthDeg ?? 46;
    this.pulseSharpness = p.pulseSharpness ?? 1.6;
    this.rotaryMode = Boolean(p.rotaryMode);
    this.rotaryBrap = p.rotaryBrap ?? 0;
    this.brapStyle = p.brapStyle || 'standard';
    this.brapCutoffRpm = p.brapCutoffRpm ?? 3400;
    this.bankDelayMsA = p.bankDelayMsA ?? 2.3;
    this.bankDelayMsB = p.bankDelayMsB ?? 2.8;
    this.tailDelayMs = p.tailDelayMs ?? 4.8;
    this.pipeFeedback = clamp(p.pipeFeedback ?? 0.42, 0.05, 0.68);
    this.drive = clamp(p.drive ?? 2.6, 1.2, 5.0);
    this.intakeLevel = p.intakeLevel ?? 0.45;
    this.exhaustCrack = p.exhaustCrack ?? 0.55;
    this.overrunToneHz = p.overrunToneHz ?? 380;
    this.overrunRate = p.overrunRate ?? 1.0;
    this.turboWhine = p.turboWhine ?? 0;
    this.subBassGain = p.subBassGain ?? 0.45;

    this.scOrderRatio = p.scOrderRatio ?? 14.5;
    this.scWhineGain = p.scWhineGain ?? 1.0;
    this.scHarmonicMix = p.scHarmonicMix ?? 0.30;
    this.scAirRush = p.scAirRush ?? 0.08;

    const f0 = (p.formants && p.formants[0]) || { freqBase: 320, freqRpm: 720, q: 2.0, gain: 0.78 };
    const f1 = (p.formants && p.formants[1]) || { freqBase: 1180, freqRpm: 1800, q: 2.6, gain: 0.55 };
    this.formant1Base = f0.freqBase;
    this.formant1Rpm = f0.freqRpm;
    this.formant1Q = f0.q;
    this.formant1Gain = f0.gain;
    this.formant2Base = f1.freqBase;
    this.formant2Rpm = f1.freqRpm;
    this.formant2Q = f1.q;
    this.formant2Gain = f1.gain;

    if (p.formant3 && p.formant3.gain > 0) {
      this.formant3Enabled = true;
      this.formant3Base = p.formant3.freqBase ?? 3200;
      this.formant3Rpm = p.formant3.freqRpm ?? 2400;
      this.formant3Q = p.formant3.q ?? 2.8;
      this.formant3Gain = p.formant3.gain;
    } else {
      this.formant3Enabled = false;
      this.formant3Gain = 0;
    }

    const hr = p.harmonicResonance;
    if (hr && Array.isArray(hr.orders) && hr.orders.length > 0 && hr.level > 0) {
      this.harmonicCount = Math.min(4, hr.orders.length);
      this.harmonicLevel = clamp(hr.level, 0, 0.75);
      this.harmonicRpmExp = hr.rpmCurveExp ?? 1.25;
      this.harmonicBrightness = clamp(hr.brightness ?? 0.75, 0, 1.2);
      for (let i = 0; i < 4; i++) {
        this.harmonicOrders[i] = i < this.harmonicCount ? hr.orders[i] : 0;
        this.harmonicGains[i] = i < this.harmonicCount ? (hr.gains?.[i] ?? 0.25) : 0;
      }
    } else {
      this.harmonicCount = 0;
      this.harmonicLevel = 0;
    }
  }

  setTelemetry(msg) {
    if (Number.isFinite(msg.rpm)) this.targetRpm = clamp(msg.rpm, 10, 24000);
    if (Number.isFinite(msg.idleRpm)) this.idleRpm = clamp(msg.idleRpm, 5, 3000);
    if (Number.isFinite(msg.revLimit)) this.revLimit = clamp(msg.revLimit, 60, 23000);
    if (Number.isFinite(msg.throttle)) this.targetThrottle = clamp(msg.throttle, 0, 1);
    if (Number.isFinite(msg.speedKmh)) this.targetSpeedKmh = Math.max(0, msg.speedKmh);
    if (Number.isFinite(msg.gear)) this.gear = msg.gear;
    if (Number.isFinite(msg.gearboxWhineAmt)) this.gearboxWhineAmt = clamp(msg.gearboxWhineAmt, 0, 1);
    if (Number.isFinite(msg.fanSuctionAmt)) this.fanSuctionAmt = clamp(msg.fanSuctionAmt, 0, 1);
    if (Number.isFinite(msg.aspirationMode)) this.aspirationMode = msg.aspirationMode | 0;
    if (Number.isFinite(msg.turboSize)) this.turboSize = clamp(msg.turboSize | 0, 0, 3);
    if (Number.isFinite(msg.chargerCount)) this.chargerCount = clamp(msg.chargerCount | 0, 1, 4);
    if (Number.isFinite(msg.boostBar)) this.targetBoostBar = clamp(msg.boostBar, 0, 10.5);
    if (Number.isFinite(msg.maxBoostBar)) this.maxBoostBar = clamp(msg.maxBoostBar, 0, 10.5);
    if (Number.isFinite(msg.dopplerRatio)) {
      this.targetDoppler = clamp(msg.dopplerRatio, 0.55, 1.85);
      if (msg.snapDoppler) this.dopplerRatio = this.targetDoppler;
    }
  }

  triggerShift(rpmFrac = 0.7, isDownshift = false) {
    this.shiftThumpEnv = isDownshift ? 0.42 : 0.34;
    this.shiftThumpPhase = 0;
    if (rpmFrac > 0.42 && this.exhaustCrack > 0.15) {
      this.shiftPopEnv = clamp(0.45 + rpmFrac * 0.75, 0.3, 1.15) * this.exhaustCrack;
      this.overrunEnergy = Math.max(this.overrunEnergy, rpmFrac * 0.65);
    }
  }

  _updateFilters(rpmFrac, throttle) {
    const sr = this.sr;
    const dop = this.dopplerRatio;
    // Scale exhaust body & manifold formants by Doppler ratio so full exhaust timbre shifts during high-speed flybys!
    const firingHz = (this.rpm / 120) * this.cylCount * dop;
    const isLowRpmEngine = this.revLimit <= 500;
    const fBody = isLowRpmEngine
      ? clamp((115 + throttle * 185 + rpmFrac * 140) * dop, 75, 1600)
      : clamp((280 + throttle * 380) * dop + firingHz * 1.45, 140, 4800);
    this.svfBody.setParams(fBody, 0.85, sr);

    const f1 = clamp((this.formant1Base + this.formant1Rpm * rpmFrac + throttle * (isLowRpmEngine ? 95 : 240)) * dop, 70, 7600);
    const f2 = clamp((this.formant2Base + this.formant2Rpm * rpmFrac + throttle * (isLowRpmEngine ? 190 : 460)) * dop, 200, 11800);
    this.svfFormant1.setParams(f1, this.formant1Q, sr);
    this.svfFormant2.setParams(f2, this.formant2Q, sr);
    if (this.formant3Enabled) {
      const f3 = clamp((this.formant3Base + this.formant3Rpm * rpmFrac + throttle * 520) * dop, 400, 14800);
      this.svfFormant3.setParams(f3, this.formant3Q, sr);
    }

    // Intake airbox / ITB induction resonance opens dramatically with throttle!
    const fIntake = clamp((420 + rpmFrac * 1550 + throttle * 520) * dop, 220, 6800);
    this.svfIntake.setParams(fIntake, 1.55 + throttle * 0.7, sr);

    // Exhaust gas flow turbulence & overrun pop cavity
    const fNoise = clamp((320 + rpmFrac * 1850 + throttle * 650) * dop, 200, 8200);
    this.svfNoise.setParams(fNoise, 1.1, sr);
    this.svfOverrun.setParams(clamp((this.overrunToneHz + rpmFrac * 440) * dop, 180, 2100), 1.9, sr);

    // X2014 Suction Fan duct airflow bandpass, Turbo BOV, & Supercharger housing resonance
    if (this.fanSuctionAmt > 0.01) {
      this.svfFan.setParams(clamp((680 + rpmFrac * 1950) * dop, 340, 5800), 2.1, sr);
    }
    if (this.aspirationMode === 1) {
      const bovBase = this.turboSize === 0 ? 3100 : this.turboSize === 2 ? 2150 : 2550;
      this.svfBov.setParams(clamp(bovBase * dop, 900, 8500), 2.3, sr);
    }
    if (this.aspirationMode === 2) {
      const scCenter = clamp((this.rpm / 60) * this.scOrderRatio * 1.42 * dop, 320, 9800);
      this.svfSc.setParams(scCenter, 2.35, sr);
    }
  }

  processBlock(outL, outR) {
    const N = outL.length;
    const sr = this.sr;
    const invSr = this.invSr;

    // Smooth control-rate smoothing constants
    const rpmAlpha = 1 - Math.exp(-32 * invSr);
    const thrAlpha = 1 - Math.exp(-42 * invSr);
    const spdAlpha = 1 - Math.exp(-18 * invSr);
    const dopAlpha = 1 - Math.exp(-36 * invSr);

    // Base delay lengths in samples (scaled live by Doppler ratio per sample!)
    const baseDelaySamplesA = this.bankDelayMsA * 0.001 * sr;
    const baseDelaySamplesB = this.bankDelayMsB * 0.001 * sr;
    const tailBaseSamples = this.tailDelayMs * 0.001 * sr;
    const asphaltL = 0.0017 * sr;
    const asphaltR = 0.0023 * sr;

    // Normalization so 24-cylinder, sharp V10/V12/4R, and 3-cylinder engines sit at balanced perceptual loudness
    const widthNorm = Math.sqrt(44 / Math.max(18, this.pulseWidthDeg));
    const cylNorm = (1.65 / Math.sqrt(Math.max(2, this.cylCount))) * widthNorm;

    for (let n = 0; n < N; n++) {
      this.rpm += (this.targetRpm - this.rpm) * rpmAlpha;
      this.throttle += (this.targetThrottle - this.throttle) * thrAlpha;
      this.speedKmh += (this.targetSpeedKmh - this.speedKmh) * spdAlpha;
      this.liveBoostBar += (this.targetBoostBar - this.liveBoostBar) * (22 * invSr);
      this.dopplerRatio += (this.targetDoppler - this.dopplerRatio) * dopAlpha;

      const rpm = this.rpm;
      const dop = this.dopplerRatio;
      const invDop = 1 / dop;
      const delaySamplesA = baseDelaySamplesA * invDop;
      const delaySamplesB = baseDelaySamplesB * invDop;
      const revLimit = this.revLimit;
      const isLowRpmEngine = revLimit <= 500;
      const rpmBase = this.idleRpm * 0.85;
      const rpmFrac = clamp((rpm - rpmBase) / Math.max(20, revLimit - rpmBase), 0, 1.08);
      const thr = this.throttle;
      const aspMode = this.aspirationMode; // 0=NA, 1=TB, 2=SC
      const boostNorm = this.maxBoostBar > 0.05 ? clamp(this.liveBoostBar / this.maxBoostBar, 0, 1.2) : 0;
      const aspSharpMult = aspMode === 0 ? 1.12 : aspMode === 1 ? 0.86 : 1.04;
      const aspCrackMult = aspMode === 1 ? (1.18 + 0.25 * boostNorm) : aspMode === 2 ? 1.05 : 0.92;

      // Update resonant SVFs every 16 samples (~3 kHz control rate -> silky zero-zipper sweeps!)
      if ((this._filterUpdateCounter & 15) === 0) {
        this._updateFilters(rpmFrac, thr);
      }
      this._filterUpdateCounter++;

      // Track sudden throttle lift -> charge exhaust overrun burble/crackle energy
      const throttleDrop = this.prevThrottleSlow - thr;
      this.prevThrottleSlow += (thr - this.prevThrottleSlow) * (6.5 * invSr);
      if (throttleDrop > 0.22 && thr < 0.18 && rpmFrac > 0.30) {
        this.overrunEnergy = Math.min(1.0, this.overrunEnergy + throttleDrop * (0.45 + rpmFrac * 0.9) * 0.04);
      }
      // Natural overrun energy decay (faster if throttle reapplied)
      this.overrunEnergy *= thr > 0.25 ? Math.exp(-14 * invSr) : Math.exp(-1.7 * invSr);

      // Rev-limiter per-cylinder ignition-cut state
      if (rpm >= revLimit * 0.988 && thr > 0.18) {
        this.revCutTimer -= invSr;
        if (this.revCutTimer <= 0) {
          this.revCutActive = !this.revCutActive;
          // Authentic rapid racing ignition-cut cadence (~18–26 Hz)
          this.revCutTimer = this.revCutActive ? (0.022 + this._rand01() * 0.016) : (0.018 + this._rand01() * 0.014);
          if (!this.revCutActive && this.exhaustCrack > 0.2) {
            // Unburned fuel ignites on recovery -> sharp exhaust bang!
            this.shiftPopEnv = Math.max(this.shiftPopEnv, 0.38 * this.exhaustCrack);
          }
        }
      } else {
        this.revCutActive = false;
        this.revCutTimer = 0;
      }

      // Rotary peripheral-port idle overlap ("brap-brap-brap")
      let brapGate = 1.0;
      if (this.rotaryBrap > 0 && rpm < this.brapCutoffRpm) {
        const idleFloor = Math.max(950, this.idleRpm * 0.9);
        const idleAmt = clamp(1 - (rpm - idleFloor) / Math.max(600, this.brapCutoffRpm - idleFloor), 0, 1);
        const brapFreq = (this.brapStyle === 'peripheral' ? 8.2 : 7.5) + (rpm / 1000) * 2.3;
        this.brapLfoPhase += brapFreq * invSr;
        if (this.brapLfoPhase >= 1) {
          this.brapLfoPhase -= 1;
          this.brapCycleAmp = 0.78 + this._rand01() * 0.44;
        }
        if (this.brapStyle === 'peripheral') {
          // Authentic 787B peripheral-port racing idle: sharp combustion bark + deep misfire-overlap trough!
          const sharpPulse = Math.exp(-this.brapLfoPhase * 4.8) * this.brapCycleAmp;
          const secondaryKick = 0.35 * Math.exp(-Math.pow((this.brapLfoPhase - 0.56) * 7.5, 2));
          const env = clamp(sharpPulse + secondaryKick, 0, 1.35);
          const thrFade = 1 - clamp(thr * 0.65, 0, 0.65);
          const depth = this.rotaryBrap * idleAmt * thrFade;
          brapGate = (1 - depth * 0.72) + depth * 1.25 * env;
        } else {
          // Asymmetric pulse: brief sharp combustion hit followed by overlap dip
          const wave = Math.pow(0.5 + 0.5 * Math.cos(this.brapLfoPhase * TWO_PI), 2.2);
          brapGate = 1.0 - this.rotaryBrap * idleAmt * 0.58 * (1 - wave);
        }
      }

      // Advance 720-degree 4-stroke cycle phase shifted by acoustic Doppler ratio!
      const cycleHz = (rpm / 120) * dop;
      const dCycle = cycleHz * invSr;
      this.prevCyclePhase = this.cyclePhase;
      this.cyclePhase += dCycle;
      const wrapped = this.cyclePhase >= 1.0;
      if (wrapped) this.cyclePhase -= 1.0;

      // Pulse duration in cycle-fraction (e.g., 46° / 720° = 0.064)
      // On-load pulses are slightly broader & heavier; off-load overrun pulses are tighter & hollower
      const widthCycle = (this.pulseWidthDeg / 720) * (0.78 + 0.36 * thr);
      const invWidth = 1 / Math.max(0.012, widthCycle);

      let bankASum = 0;
      let bankBSum = 0;
      let intakeSum = 0;

      // Evaluate discrete firing events & active blowdown envelopes for every cylinder
      const pPrev = this.prevCyclePhase;
      const pCur = this.cyclePhase;
      const jitterScale = (1 - rpmFrac * 0.55) * 0.13 + 0.04;

      for (let c = 0; c < this.cylCount; c++) {
        const fPhase = this.firingPhases[c];
        // Detect if crankshaft just crossed this cylinder's firing angle
        const fired = wrapped
          ? (fPhase >= pPrev || fPhase < pCur)
          : (fPhase >= pPrev && fPhase < pCur);

        if (fired) {
          // Ignition cut during rev limiter drops ~75% of firing strokes for gritty motorsport bounce
          const cutThisStroke = this.revCutActive && this._rand01() < 0.78;
          if (!cutThisStroke) {
            this.cylPulseAge[c] = 0;
            const randVar = 1 + this._rand() * jitterScale;
            // Combustion pressure rises sharply with throttle load while preserving rich idle thump/brap
            const loadPressure = 0.62 + 0.62 * Math.pow(thr, 0.72);
            this.cylPulseAmp[c] = this.cylGainVar[c] * randVar * loadPressure * brapGate;
            this.cylPulseSharp[c] = this.pulseSharpness * aspSharpMult * (0.88 + 0.35 * thr);
            if (isLowRpmEngine) {
              // Massive compression-ignition diesel knock & pressure wave per cylinder firing
              this.dieselKnockEnv = Math.min(1.6, this.dieselKnockEnv * 0.35 + (0.68 + 0.52 * thr) * randVar);
            }
          }
        }

        const age = this.cylPulseAge[c];
        if (age < widthCycle * 2.6) {
          // Advance normalized blowdown time u in [0..2.6]
          const u = age * invWidth;
          // Physical cylinder blowdown pressure pulse:
          // Fast exponential rise (exhaust valve opening) + sharper/softer peak + asymmetric decay + negative scavenging dip
          let pulse;
          if (this.rotaryMode) {
            // Wankel peripheral exhaust port uncovers almost instantaneously -> razor sharp impulse!
            const rise = 1 - Math.exp(-u * 14.0);
            const decay = Math.exp(-u * (2.6 + 0.5 * this.cylPulseSharp[c]));
            const scavenge = -0.34 * Math.exp(-Math.pow((u - 1.15) * 2.2, 2));
            pulse = rise * decay * 2.4 + scavenge;
          } else {
            // 4-stroke poppet-valve exhaust blowdown pressure curve
            const a = this.cylPulseSharp[c];
            const rise = Math.pow(Math.min(1, u * 3.4), 1.35);
            const decay = Math.exp(-u * (1.85 + 0.45 * a));
            // Subtle secondary Helmholtz exhaust port reflection / scavenging trough
            const scavenge = -0.26 * Math.exp(-Math.pow((u - 1.25) * 2.0, 2));
            pulse = rise * decay * 2.15 + scavenge;
          }

          const val = pulse * this.cylPulseAmp[c];
          if (this.firingBanks[c] === 0) bankASum += val;
          else bankBSum += val;

          // Intake stroke suction pulse (peaks ~180° offset, opens up loudly with throttle!)
          if (u < 1.2) {
            intakeSum += Math.sin(u * Math.PI * 0.83) * Math.exp(-u * 1.4) * this.cylPulseAmp[c];
          }

          this.cylPulseAge[c] = age + dCycle;
        }
      }

      bankASum *= cylNorm;
      bankBSum *= cylNorm;
      intakeSum *= cylNorm;

      // Subtle low-frequency crankshaft pressure thump (physical cylinder-block vibration, Doppler-shifted)
      let crankSub;
      if (isLowRpmEngine) {
        // Ultra-low-RPM marine diesel: seismic 38–88 Hz sub-bass throb + per-cylinder diesel ignition knock
        const subHz = clamp((38 + rpmFrac * 48) * dop, 28, 140);
        this.crankSubPhase += subHz * invSr;
        if (this.crankSubPhase >= 1) this.crankSubPhase -= 1;
        const knockHz = clamp((72 + rpmFrac * 95 + thr * 40) * dop, 48, 280);
        this.dieselKnockPhase += knockHz * invSr;
        if (this.dieselKnockPhase >= 1) this.dieselKnockPhase -= 1;
        const knockWave =
          (Math.sin(this.dieselKnockPhase * TWO_PI) * 0.68 +
            Math.sin(this.dieselKnockPhase * TWO_PI * 2.02) * 0.32 +
            this._rand() * 0.22) *
          this.dieselKnockEnv;
        this.dieselKnockEnv *= Math.exp(-(14 + rpmFrac * 18) * invSr);
        const throb = 0.45 + 0.55 * Math.min(1.2, this.dieselKnockEnv);
        crankSub =
          (Math.sin(this.crankSubPhase * TWO_PI) * 0.75 +
            Math.sin(this.crankSubPhase * TWO_PI * 2.0) * 0.32) *
            this.subBassGain *
            (0.45 + 0.55 * thr) *
            throb +
          knockWave * 0.85;
        bankASum += knockWave * 0.42;
        bankBSum += knockWave * 0.38;
      } else {
        const crankFreq = Math.min(720, (rpm / 60) * Math.min(4, this.cylCount * 0.25) * dop);
        this.crankSubPhase += crankFreq * invSr;
        if (this.crankSubPhase >= 1) this.crankSubPhase -= 1;
        crankSub = Math.sin(this.crankSubPhase * TWO_PI) * this.subBassGain * (0.28 + 0.55 * thr) * brapGate;
      }

      // ==================== EXHAUST OVERRUN BURBLE & SHIFT POPS ====================
      if (this.popCooldown > 0) this.popCooldown -= invSr;
      const effCrack = this.exhaustCrack * aspCrackMult;
      if (this.overrunEnergy > 0.14 && effCrack > 0.15 && this.popCooldown <= 0 && thr < 0.14) {
        // Probabilistic rapid crackle/burble firing in hot exhaust manifold
        const popProb = (12 + 28 * this.overrunEnergy) * effCrack * this.overrunRate * invSr;
        if (this._rand01() < popProb) {
          this.popEnv = (0.35 + this._rand01() * 0.85) * this.overrunEnergy * effCrack;
          this.popDecay = Math.exp(-(24 + this._rand01() * 28) * invSr);
          this.popCooldown = (0.026 + this._rand01() * 0.052) / Math.max(0.6, this.overrunRate);
        }
      }

      let popSignal = 0;
      if (this.popEnv > 0.001 || this.shiftPopEnv > 0.001) {
        const totalPop = this.popEnv + this.shiftPopEnv;
        const popBurst = this._rand() * totalPop;
        popSignal = this.svfOverrun.processBP(popBurst) * 2.4 + popBurst * 0.35;
        this.popEnv *= this.popDecay;
        this.shiftPopEnv *= Math.exp(-20 * invSr);
      }

      // Mechanical sequential shift thump
      let shiftThump = 0;
      if (this.shiftThumpEnv > 0.001) {
        const thumpFreq = 65 + this.shiftThumpEnv * 190;
        this.shiftThumpPhase += thumpFreq * invSr;
        shiftThump = Math.sin(this.shiftThumpPhase * TWO_PI) * this.shiftThumpEnv * 0.65;
        this.shiftThumpEnv *= Math.exp(-26 * invSr);
      }

      // ==================== DUAL-BANK EXHAUST WAVEGUIDE ====================
      // Each cylinder bank feeds its own header pipe with damped standing-wave reflection
      const refA = this.pipeA.readFrac(delaySamplesA);
      this.pipeADamp += (refA - this.pipeADamp) * 0.34;
      const inA = fastTanh(bankASum + popSignal * 0.45 - this.pipeADamp * this.pipeFeedback * 0.65);
      this.pipeA.write(inA);

      const refB = this.pipeB.readFrac(delaySamplesB);
      this.pipeBDamp += (refB - this.pipeBDamp) * 0.34;
      const inB = fastTanh(bankBSum + popSignal * 0.45 - this.pipeBDamp * this.pipeFeedback * 0.65);
      this.pipeB.write(inB);

      // Collector merges both banks into main tailpipe waveguide (subtle heat/flow length shift + Doppler shift)
      const collectorRaw = (inA + inB) * 0.64 + crankSub * 0.55;
      const tailDelay = tailBaseSamples * (1.0 - 0.14 * rpmFrac) * invDop;
      const tailRef = this.tailPipe.readFrac(tailDelay);
      this.tailDamp += (tailRef - this.tailDamp) * (0.28 + 0.16 * thr);
      const tailWave = fastTanh((collectorRaw + this.tailDamp * this.pipeFeedback) * (0.90 + 0.35 * thr));
      this.tailPipe.write(tailWave);

      // Asymmetric exhaust gas saturation (adds realistic warm even harmonics & metallic bite under WOT!)
      const loadDrive = this.drive * (0.82 + 0.48 * thr) * (0.86 + 0.26 * rpmFrac);
      const driven = fastTanh((tailWave + 0.09 * tailWave * tailWave) * loadDrive);

      // Parallel acoustic shaping: Exhaust Low Body + Dual Manifold Resonant Formants
      // NA = crisp metallic top-end + loud ITB intake; TB = deeper turbine-damped body; SC = raw direct exhaust!
      const bodyBoost = aspMode === 1 ? 1.14 : aspMode === 2 ? 1.08 : 0.96;
      const upperFormBoost = aspMode === 0 ? 1.18 : aspMode === 1 ? 0.82 : 1.04;
      const exhaustBody = this.svfBody.processLP(driven) * 0.72 * bodyBoost;
      const form1 = this.svfFormant1.processBP(driven) * this.formant1Gain * (0.58 + 0.58 * thr);
      const form2 = this.svfFormant2.processBP(driven) * this.formant2Gain * upperFormBoost * (0.42 + 0.82 * thr * (0.45 + 0.55 * rpmFrac));
      const form3 = this.formant3Enabled
        ? this.svfFormant3.processBP(driven) * this.formant3Gain * upperFormBoost * (0.28 + 0.86 * thr * (0.35 + 0.65 * rpmFrac))
        : 0;

      // ==================== HARMONIC STANDING-WAVE TUBE RESONATOR ====================
      // Captures pure musical exhaust/surge-tank standing-wave overtones (e.g. LFA 1LR 5x+7.5x+10x, R26B 4x+8x+12x)
      let harmonicSig = 0;
      if (this.harmonicLevel > 0.001 && this.harmonicCount > 0) {
        const revHz = (rpm / 60) * dop;
        let hSum = 0;
        const bright = this.harmonicBrightness * (0.45 + 0.55 * thr);
        for (let hi = 0; hi < this.harmonicCount; hi++) {
          const hFreq = revHz * this.harmonicOrders[hi];
          if (hFreq < 14200) {
            let ph = this.harmonicPhases[hi] + hFreq * invSr;
            if (ph >= 1) ph -= Math.floor(ph);
            this.harmonicPhases[hi] = ph;
            const s1 = Math.sin(ph * TWO_PI);
            const s2 = bright > 0.05 ? Math.sin(ph * TWO_PI * 2.0) * 0.24 * bright : 0;
            hSum += (s1 + s2) * this.harmonicGains[hi];
          }
        }
        const rpmBlend = Math.pow(clamp(rpmFrac, 0.05, 1.05), this.harmonicRpmExp);
        const cutScale = this.revCutActive ? 0.24 : 1.0;
        const pulseSync = 0.78 + 0.22 * Math.min(1.5, Math.abs(tailWave));
        harmonicSig =
          fastTanh(hSum * (1.1 + 0.6 * thr)) *
          this.harmonicLevel *
          (0.24 + 0.76 * rpmBlend) *
          (0.32 + 0.68 * thr) *
          pulseSync *
          brapGate *
          cutScale;
      }

      // ==================== INTAKE PLENUM / ITB INDUCTION & COMBUSTION AIR GRIT ====================
      const white = this._rand();
      // Modulate gas turbulence noise by live cylinder pressure pulses -> sounds like rushing air through headers!
      const pulseMod = 0.25 + 0.75 * Math.min(1.5, Math.abs(bankASum + bankBSum));
      const gasGrit = this.svfNoise.processBP(white * pulseMod) * (0.08 + 0.22 * thr) * (0.45 + 0.65 * rpmFrac);
      const intakeAspMult = aspMode === 0 ? 1.42 : aspMode === 2 ? 1.05 : 0.78;
      const intakeBark = this.svfIntake.processBP(intakeSum * (0.5 + 0.9 * thr) + white * 0.14 * thr)
        * this.intakeLevel * intakeAspMult * (0.15 + 0.85 * Math.pow(thr, 1.15));

      // ==================== FORCED INDUCTION ACOUSTICS (TB SPOOL+BOV vs SC GEAR-ROTOR WHINE) ====================
      let fiSig = 0;
      if (aspMode === 1) {
        // TURBOCHARGER: boost-driven turbine spool whine + pressurized air whoosh + lift-off BOV flutter!
        const prevBoost = this.turboBoost;
        const boostScale = clamp(this.liveBoostBar / 1.4, 0, 3.6);
        this.turboBoost += (boostScale - this.turboBoost) * (12 * invSr);
        const multiAmt = 1 + ((this.chargerCount || 1) - 1) * 0.14;

        // Trigger unmistakable Blow-Off Valve flutter ("psshhh / stu-tu-tu") on sudden throttle lift under boost!
        if (prevBoost > 0.22 && thr < 0.12 && this.bovEnv < 0.08) {
          this.bovEnv = clamp((0.28 + prevBoost * 0.45) * multiAmt, 0.25, 1.35);
          this.bovFlutterPhase = 0;
        }

        // Turbine pitch profile differs clearly by Low / Mid / High / Ultra-High turbo housing size + Doppler shift
        const baseHz = this.turboSize === 0 ? 2550 : this.turboSize === 3 ? 1450 : this.turboSize === 2 ? 1750 : 2100;
        const spanHz = this.turboSize === 0 ? 3400 : this.turboSize === 3 ? 6200 : this.turboSize === 2 ? 4850 : 3950;
        const turboHz = clamp((baseHz + Math.min(2.4, this.turboBoost) * spanHz * 0.62 + rpmFrac * 1450) * dop, 650, 13500);
        this.turboPhase += turboHz * invSr;
        if (this.turboPhase >= 1) this.turboPhase -= 1;

        const turbineTone = Math.sin(this.turboPhase * TWO_PI) * 0.72 + Math.sin(this.turboPhase * TWO_PI * 2.008) * 0.28;
        const boostPresence = clamp(this.turboBoost * (0.45 + 0.55 * thr) * multiAmt, 0, 2.0);
        const turboWhoosh = this.svfBov.processBP(white) * boostPresence * 0.095;
        fiSig = turbineTone * boostPresence * 0.085 + turboWhoosh;

        if (this.bovEnv > 0.002) {
          // Big high/ultra-high turbo flutters slower & deeper ("stu-tu-tu"); small low-RPM turbo gives crisp fast release
          const flutterHz = this.turboSize === 0 ? 24.0 : this.turboSize === 3 ? 10.5 : this.turboSize === 2 ? 13.5 : 17.5;
          const bovDecay = this.turboSize === 0 ? 11.0 : this.turboSize === 3 ? 4.4 : this.turboSize === 2 ? 5.6 : 7.8;
          this.bovFlutterPhase += flutterHz * invSr;
          const flutter = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(this.bovFlutterPhase * TWO_PI), 1.6);
          fiSig += this.svfBov.processBP(white) * this.bovEnv * flutter * 0.72;
          this.bovEnv *= Math.exp(-bovDecay * invSr);
        }
      } else if (aspMode === 2) {
        // SUPERCHARGER: crank-locked twin-screw/Roots mechanical whine (instant RPM lock, zero lag!)
        this.turboBoost = 0;
        this.bovEnv = 0;
        const multiAmt = 1 + ((this.chargerCount || 1) - 1) * 0.14;
        const scBarNorm = clamp((this.maxBoostBar || 0.9) / 1.0, 0.25, 1.55);
        const scFundamental = clamp((rpm / 60) * this.scOrderRatio * dop, 140, 9200);
        this.scPhase1 += scFundamental * invSr;
        if (this.scPhase1 >= 1) this.scPhase1 -= 1;
        this.scPhase2 += (scFundamental * 2.004) * invSr;
        if (this.scPhase2 >= 1) this.scPhase2 -= 1;
        this.scPhase3 += (scFundamental * 3.011) * invSr;
        if (this.scPhase3 >= 1) this.scPhase3 -= 1;
        this.scSubPhase += (scFundamental * 0.5) * invSr;
        if (this.scSubPhase >= 1) this.scSubPhase -= 1;

        const hMix = this.scHarmonicMix;
        const rawSc =
          Math.sin(this.scPhase1 * TWO_PI) * 0.68 +
          Math.sin(this.scPhase2 * TWO_PI) * (0.28 + 0.42 * hMix) +
          Math.sin(this.scPhase3 * TWO_PI) * (0.08 + 0.30 * hMix) +
          Math.sin(this.scSubPhase * TWO_PI) * 0.14 +
          white * (this.scAirRush * (0.25 + 0.75 * thr));
        const scFiltered = this.svfSc.processBP(rawSc) * 1.48 + rawSc * 0.42;
        // Loud instantaneous twin-screw scream on throttle, subtle gear whine on coast
        const scLoad = 0.16 + 0.84 * Math.pow(thr, 0.52);
        const scVol = 0.095 * this.scWhineGain * scBarNorm * multiAmt * scLoad * (0.38 + 0.62 * rpmFrac);
        fiSig = fastTanh(scFiltered * 1.25) * scVol;
      } else {
        this.turboBoost *= Math.exp(-10 * invSr);
        this.bovEnv *= Math.exp(-15 * invSr);
      }

      // ==================== RACING STRAIGHT-CUT GEARBOX WHINE ====================
      let gearboxSig = 0;
      if (this.gearboxWhineAmt > 0.01 && this.speedKmh > 12 && this.gear > 0) {
        const spdNorm = clamp(this.speedKmh / 320, 0, 1.4);
        const whineHz = clamp((320 + spdNorm * 2450 + this.gear * 95) * dop, 180, 7600);
        this.gearWhinePhase += whineHz * invSr;
        if (this.gearWhinePhase >= 1) this.gearWhinePhase -= 1;
        this.gearWhinePhase2 += (whineHz * 1.502) * invSr;
        if (this.gearWhinePhase2 >= 1) this.gearWhinePhase2 -= 1;

        // Straight-cut dog-box sings under both acceleration load AND coasting deceleration
        const loadAmt = 0.35 + 0.65 * Math.max(thr, 0.35);
        const gearVol = this.gearboxWhineAmt * 0.048 * Math.min(1, this.speedKmh / 90) * loadAmt;
        gearboxSig = (Math.sin(this.gearWhinePhase * TWO_PI) * 0.72 + Math.sin(this.gearWhinePhase2 * TWO_PI) * 0.28) * gearVol;
      }

      // ==================== X2014 ACTIVE REAR SUCTION FAN TURBINE ====================
      let fanSig = 0;
      if (this.fanSuctionAmt > 0.01) {
        // 10-blade high-speed axial suction fan: jet-like filtered airflow + harmonic turbine spin (Doppler-shifted)
        const fanBaseHz = clamp((420 + rpmFrac * 1850) * dop, 240, 6400);
        this.fanPhase1 += fanBaseHz * invSr;
        if (this.fanPhase1 >= 1) this.fanPhase1 -= 1;
        this.fanPhase2 += (fanBaseHz * 2.02) * invSr;
        if (this.fanPhase2 >= 1) this.fanPhase2 -= 1;

        const fanWhoosh = this.svfFan.processBP(white) * (0.14 + 0.24 * rpmFrac);
        const fanTurbine = (Math.sin(this.fanPhase1 * TWO_PI) * 0.65 + Math.sin(this.fanPhase2 * TWO_PI) * 0.35) * (0.04 + 0.08 * rpmFrac);
        fanSig = (fanWhoosh + fanTurbine) * this.fanSuctionAmt;
      }

      // ==================== FINAL MIX + SUBTLE STEREO BANK & ASPHALT SPACE ====================
      const masterDyn = 0.62 + 0.24 * rpmFrac + 0.26 * thr;
      const monoCore = (exhaustBody + form1 + form2 + form3 + harmonicSig + gasGrit + intakeBark) * masterDyn
        + popSignal * 0.42
        + shiftThump
        + fiSig
        + gearboxSig
        + fanSig;

      // Subtle stereo width from Left/Right cylinder bank difference + track ground bounce
      const bankDiff = (inA - inB) * 0.14 * masterDyn;
      const dryL = monoCore + bankDiff;
      const dryR = monoCore - bankDiff;

      const reflL = this.asphaltDelayL.readFrac(asphaltL);
      const reflR = this.asphaltDelayR.readFrac(asphaltR);
      this.asphaltDelayL.write(dryL);
      this.asphaltDelayR.write(dryR);

      let sL = fastTanh((dryL + reflR * 0.11) * 0.72);
      let sR = fastTanh((dryR + reflL * 0.11) * 0.72);

      // Clean 1-pole DC blocker (~15 Hz) prevents any DC offset buildup from asymmetric saturation
      const outSampleL = sL - this.dcPrevInL + 0.997 * this.dcPrevOutL;
      this.dcPrevInL = sL;
      this.dcPrevOutL = outSampleL;

      const outSampleR = sR - this.dcPrevInR + 0.997 * this.dcPrevOutR;
      this.dcPrevInR = sR;
      this.dcPrevOutR = outSampleR;

      outL[n] = clamp(outSampleL, -0.98, 0.98);
      outR[n] = clamp(outSampleR, -0.98, 0.98);
    }
  }
}

// Register as AudioWorkletProcessor when running inside Web Audio WorkletGlobalScope
if (typeof AudioWorkletProcessor !== 'undefined' && typeof registerProcessor === 'function') {
  class EngineWorkletProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.core = new EngineWorkletCore(sampleRate);
      this.port.onmessage = (e) => {
        const msg = e.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'profile') {
          this.core.applyProfile(msg.profile);
        } else if (msg.type === 'telemetry') {
          this.core.setTelemetry(msg);
        } else if (msg.type === 'shift') {
          this.core.triggerShift(msg.rpmFrac, msg.isDownshift);
        }
      };
    }

    process(_inputs, outputs) {
      const output = outputs[0];
      if (!output || output.length === 0) return true;
      const outL = output[0];
      const outR = output[1] || output[0];
      this.core.processBlock(outL, outR);
      return true;
    }
  }

  registerProcessor('engine-physical-processor', EngineWorkletProcessor);
}
