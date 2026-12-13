/**
 * Universal Racing 2 — Ultra-Realism Physical Modeling Combustion & Multi-Runner Waveguide AudioWorklet (v2)
 *
 * Zero external audio samples — 100% real-time sample-accurate physical synthesis at 44.1 / 48 kHz:
 *  1. Per-cylinder 720° crankshaft integrator with stochastic cycle-to-cycle ignition-angle jitter & pressure variance
 *  2. True Dual-Regime Physics: ON-LOAD supersonic exhaust blowdown + pulse-synchronized combustion gas turbulence
 *     vs. OFF-LOAD (deceleration/engine-braking) fuel-cut hollow negative-pressure pumping resonance
 *  3. True cycle-level Peripheral-Port Rotary misfire/overlap brap (actual probabilistic rotor misfire + rich refire)
 *  4. Individual Per-Cylinder Exhaust Manifold Runners (up to 24 independent waveguides with unequal/equal lengths)
 *     -> Dual-Bank Collectors -> X-Pipe / H-Pipe Crossover Interference -> Temperature-scaled Tailpipe Waveguide
 *     -> Helmholtz Muffler Chamber + 4-stage Allpass Metallic Pipe Dispersion
 *  5. Independent Intake Plenum / ITB Waveguide & throttle-butterfly induction bark
 *  6. RPM-locked Mechanical Valvetrain / Chain / Injector high-frequency texture & overrun gear-backlash whine
 *  7. Twin-Screw / Roots Supercharger with physical Bypass Valve opening/closing & 4-harmonic lobe mesh,
 *     plus Turbocharger spool whine + pressurized whoosh + lift-off BOV flutter
 *  8. Camera-perspective dual-mic blending (Front Intake/Engine-Bay vs Rear Exhaust Tailpipe)
 */

const TWO_PI = Math.PI * 2;
const MAX_CYLINDERS = 24;
const RUNNER_DELAY_SIZE = 512; // ~10.6ms at 48kHz (covers up to ~3.5m individual exhaust header runner)
const PIPE_DELAY_SIZE = 2048;  // ~42.6ms at 48kHz (collectors, tailpipe, intake plenum)

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function fastTanh(x) {
  if (x > 3.6) return 1;
  if (x < -3.6) return -1;
  const x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
}

/**
 * 2-pole Cytomic / Chamberlin State Variable Filter (zero-allocation sample-rate resonant filter).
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
    const fc = clamp(freqHz, 22, sr * 0.43);
    const Q = clamp(q, 0.45, 14.0);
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
    return v1 * this.k;
  }

  processLP(v0) {
    const v3 = v0 - this.ic2eq;
    const v1 = this.a1 * this.ic1eq + this.a2 * v3;
    const v2 = this.ic2eq + this.a2 * this.ic1eq + this.a3 * v3;
    this.ic1eq = 2 * v1 - this.ic1eq;
    this.ic2eq = 2 * v2 - this.ic2eq;
    return v2;
  }

  processHP(v0) {
    const v3 = v0 - this.ic2eq;
    const v1 = this.a1 * this.ic1eq + this.a2 * v3;
    const v2 = this.ic2eq + this.a2 * this.ic1eq + this.a3 * v3;
    this.ic1eq = 2 * v1 - this.ic1eq;
    this.ic2eq = 2 * v2 - this.ic2eq;
    return v0 - this.k * v1 - v2;
  }
}

/**
 * Interpolated Fractional Delay Line (Waveguide Pipe Segment).
 */
class DelayLine {
  constructor(size = PIPE_DELAY_SIZE) {
    this.size = size;
    this.mask = size - 1;
    this.buf = new Float32Array(size);
    this.idx = 0;
  }

  clear() {
    this.buf.fill(0);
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

/**
 * Short Schroeder Allpass Filter for metallic exhaust pipe dispersion (creates realistic hollow tube ring).
 */
class AllpassPipe {
  constructor(maxLen = 256) {
    this.size = maxLen;
    this.mask = maxLen - 1;
    this.buf = new Float32Array(maxLen);
    this.idx = 0;
  }

  clear() {
    this.buf.fill(0);
    this.idx = 0;
  }

  process(x, delaySamples, g) {
    const d = clamp(Math.round(delaySamples), 2, this.size - 2);
    const rIdx = (this.idx - d + this.size) & this.mask;
    const delayed = this.buf[rIdx];
    const v = x - g * delayed;
    this.buf[this.idx] = v;
    this.idx = (this.idx + 1) & this.mask;
    return delayed + g * v;
  }
}

export class EngineWorkletCore {
  constructor(sampleRate) {
    this.sr = sampleRate || 48000;
    this.invSr = 1 / this.sr;
    this.rngState = 0x13579bdf;

    // Smoothed live telemetry state
    this.rpm = 1000;
    this.targetRpm = 1000;
    this.idleRpm = 1000;
    this.revLimit = 9000;
    this.throttle = 0;
    this.targetThrottle = 0;
    this.loadEnv = 0; // Smoothed physical combustion load [0..1] (lags slightly behind throttle butterfly)
    this.speedKmh = 0;
    this.targetSpeedKmh = 0;
    this.gear = 1;
    this.gearboxWhineAmt = 0;
    this.fanSuctionAmt = 0;
    this.aspirationMode = 0; // 0=NA, 1=TB, 2=SC
    this.turboSize = 1;      // 0=low, 1=mid, 2=high, 3=ultra_high
    this.chargerCount = 1;
    this.targetBoostBar = 0;
    this.liveBoostBar = 0;
    this.maxBoostBar = 0;
    this.targetDoppler = 1.0;
    this.dopplerRatio = 1.0;

    // Camera perspective dual-mic balance: 0 = Rear Chase (Exhaust focus), 1 = Hood/Bumper (Intake/EngineBay focus), 2 = TV/Far
    this.micPerspective = 0; // 0..1 continuous blend toward front intake/engine-bay mic
    this.targetMicPerspective = 0;

    // 720-degree 4-stroke cycle phase [0..1)
    this.cyclePhase = 0;
    this.prevCyclePhase = 0;

    // Per-cylinder physical state (up to 24 cylinders)
    this.cylCount = 8;
    this.firingPhases = new Float32Array(MAX_CYLINDERS);
    this.firingBanks = new Uint8Array(MAX_CYLINDERS);
    this.cylGainVar = new Float32Array(MAX_CYLINDERS);
    this.cylRunnerMs = new Float32Array(MAX_CYLINDERS);
    this.cylNextJitter = new Float32Array(MAX_CYLINDERS);   // Cycle-to-cycle ignition angle jitter
    this.cylPulseAge = new Float32Array(MAX_CYLINDERS);
    this.cylPulseAmp = new Float32Array(MAX_CYLINDERS);
    this.cylPulseSharp = new Float32Array(MAX_CYLINDERS);
    this.cylPulseLoad = new Float32Array(MAX_CYLINDERS);    // Captured combustion load at ignition instant
    this.cylMisfireCarry = new Float32Array(MAX_CYLINDERS); // Unburned charge carried to next stroke (rotary brap!)
    this.cylIntakeAge = new Float32Array(MAX_CYLINDERS);
    this.cylIntakeAmp = new Float32Array(MAX_CYLINDERS);

    // Individual exhaust manifold runner waveguides per cylinder!
    this.runnerPipes = [];
    this.runnerDamp = new Float32Array(MAX_CYLINDERS);
    for (let i = 0; i < MAX_CYLINDERS; i++) {
      this.runnerPipes.push(new DelayLine(RUNNER_DELAY_SIZE));
    }

    // Engine acoustic profile parameters
    this.pulseWidthDeg = 46;
    this.pulseSharpness = 1.6;
    this.rotaryMode = false;
    this.rotaryBrap = 0;
    this.brapStyle = 'standard';
    this.brapCutoffRpm = 3400;
    this.brapCycleAmp = 1.0;
    this.bankDelayMsA = 2.3;
    this.bankDelayMsB = 2.8;
    this.tailDelayMs = 4.8;
    this.runnerSpread = 0.08;    // Relative runner-length variation across cylinders (0.015=equal-length, 0.16=unequal)
    this.runnerFeedback = 0.28;  // Standing wave bounce inside individual header runners
    this.crossoverMix = 0.22;    // X-pipe / H-pipe bank-to-bank acoustic coupling
    this.pipeFeedback = 0.42;
    this.pipeDispersion = 0.34;  // Metallic tube allpass dispersion coefficient
    this.drive = 2.6;
    this.intakeLevel = 0.48;
    this.intakePipeMs = 1.85;    // Intake plenum / ITB runner acoustic length
    this.mechNoiseLevel = 0.22;  // Valvetrain / timing chain / injector mechanical texture
    this.offLoadHollow = 0.65;   // Strength of off-throttle hollow pipe pumping character
    this.ignitionJitterDeg = 1.6;
    this.exhaustCrack = 0.55;
    this.overrunToneHz = 380;
    this.overrunRate = 1.0;
    this.turboWhine = 0;
    this.subBassGain = 0.45;
    this.helmholtzHz = 135;
    this.helmholtzQ = 2.4;
    this.helmholtzGain = 0.28;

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

    // Subtle acoustic standing-wave harmonic reinforcement (kept organic & noise/pulse-modulated, never organ-like!)
    this.harmonicLevel = 0;
    this.harmonicRpmExp = 1.25;
    this.harmonicBrightness = 0.75;
    this.harmonicCount = 0;
    this.harmonicOrders = new Float32Array(4);
    this.harmonicGains = new Float32Array(4);
    this.harmonicPhases = new Float32Array(4);

    // Supercharger acoustics (with physical Bypass Valve simulation!)
    this.scOrderRatio = 14.5;
    this.scWhineGain = 1.0;
    this.scHarmonicMix = 0.30;
    this.scAirRush = 0.08;
    this.scBypassClosed = 0; // 0 = bypass open (quiet coast), 1 = bypass slammed shut (full twin-screw scream!)

    // Collectors, Tailpipe, Intake Plenum, Asphalt reflection & Metallic Allpass Dispersion
    this.collectorPipeA = new DelayLine(PIPE_DELAY_SIZE);
    this.collectorPipeB = new DelayLine(PIPE_DELAY_SIZE);
    this.tailPipe = new DelayLine(PIPE_DELAY_SIZE);
    this.intakePipe = new DelayLine(RUNNER_DELAY_SIZE);
    this.asphaltDelayL = new DelayLine(512);
    this.asphaltDelayR = new DelayLine(512);

    this.allpass1 = new AllpassPipe(256);
    this.allpass2 = new AllpassPipe(256);
    this.allpass3 = new AllpassPipe(256);
    this.allpass4 = new AllpassPipe(256);

    // One-pole thermal/wall damping states & DC blockers
    this.collADamp = 0;
    this.collBDamp = 0;
    this.tailDamp = 0;
    this.intakeDamp = 0;
    this.dcPrevInL = 0;
    this.dcPrevOutL = 0;
    this.dcPrevInR = 0;
    this.dcPrevOutR = 0;

    // Resonant manifold, Helmholtz, intake, off-load, mechanical, and FI filters
    this.svfBody = new SVFilter();
    this.svfHelmholtz = new SVFilter();
    this.svfFormant1 = new SVFilter();
    this.svfFormant2 = new SVFilter();
    this.svfFormant3 = new SVFilter();
    this.svfOffLoad = new SVFilter();
    this.svfIntake1 = new SVFilter();
    this.svfIntake2 = new SVFilter();
    this.svfGasGrit = new SVFilter();
    this.svfMech = new SVFilter();
    this.svfOverrun = new SVFilter();
    this.svfFan = new SVFilter();
    this.svfBov = new SVFilter();
    this.svfSc = new SVFilter();

    // Low-frequency block throb & marine diesel knock states
    this.crankSubPhase = 0;
    this.brapLfoPhase = 0;
    this.dieselKnockEnv = 0;
    this.dieselKnockPhase = 0;

    // Rev-limiter per-cylinder ignition-cut state
    this.revCutActive = false;
    this.revCutTimer = 0;

    // Overrun exhaust burble / crackle / shotgun pop state
    this.prevThrottleSlow = 0;
    this.overrunEnergy = 0;
    this.popEnv = 0;
    this.popDecay = 0.996;
    this.popCooldown = 0;
    this.popFreqJitter = 1.0;

    // Turbo spool inertia & BOV flutter state
    this.turboBoost = 0;
    this.turboPhase = 0;
    this.bovEnv = 0;
    this.bovFlutterPhase = 0;

    // Mechanical Supercharger twin-screw 4-harmonic rotor phases
    this.scPhase1 = 0;
    this.scPhase2 = 0;
    this.scPhase3 = 0;
    this.scPhase4 = 0;
    this.scSubPhase = 0;

    // Straight-cut gearbox whine & X2014 suction fan phases
    this.gearWhinePhase = 0;
    this.gearWhinePhase2 = 0;
    this.fanPhase1 = 0;
    this.fanPhase2 = 0;

    // Mechanical valve/cam tick phase
    this.mechTickPhase = 0;

    // Shift pop & mechanical clunk trigger
    this.shiftPopEnv = 0;
    this.shiftThumpEnv = 0;
    this.shiftThumpPhase = 0;

    this._filterUpdateCounter = 0;
    this.applyProfile(null);
  }

  _rand() {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return (this.rngState / 4294967296) * 2 - 1;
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
    this.bankDelayMsA = p.bankDelayMsA ?? 2.3;
    this.bankDelayMsB = p.bankDelayMsB ?? 2.8;
    this.runnerSpread = clamp(p.runnerSpread ?? 0.09, 0.008, 0.30);
    this.runnerFeedback = clamp(p.runnerFeedback ?? 0.28, 0.05, 0.55);
    this.crossoverMix = clamp(p.crossoverMix ?? 0.22, 0.0, 0.65);

    const customRunners = Array.isArray(p.runnerDelaysMs) ? p.runnerDelaysMs : null;

    for (let i = 0; i < this.cylCount; i++) {
      this.firingPhases[i] = (((angles[i] % 720) + 720) % 720) / 720;
      this.firingBanks[i] = banks[i] ? 1 : 0;

      // Deterministic organic per-cylinder acoustic & runner-length variance
      const hash = Math.sin((i + 1) * 12.9898 + this.cylCount * 78.233) * 43758.5453;
      const frac = hash - Math.floor(hash);
      this.cylGainVar[i] = 0.91 + frac * 0.18;

      if (customRunners && Number.isFinite(customRunners[i])) {
        this.cylRunnerMs[i] = clamp(customRunners[i], 0.45, 9.5);
      } else {
        const bankBase = this.firingBanks[i] === 0 ? this.bankDelayMsA : this.bankDelayMsB;
        // Individual header runner is roughly 42–62% of bank length with physical fore/aft geometry offset
        const posNorm = this.cylCount > 1 ? (i / (this.cylCount - 1)) * 2 - 1 : 0;
        const spreadOffset = (posNorm * 0.65 + (frac * 2 - 1) * 0.35) * this.runnerSpread;
        this.cylRunnerMs[i] = clamp(bankBase * 0.52 * (1 + spreadOffset), 0.45, 9.5);
      }

      this.cylNextJitter[i] = 0;
      this.cylPulseAge[i] = 10;
      this.cylPulseAmp[i] = 0;
      this.cylPulseSharp[i] = 1.6;
      this.cylPulseLoad[i] = 0;
      this.cylMisfireCarry[i] = 0;
      this.cylIntakeAge[i] = 10;
      this.cylIntakeAmp[i] = 0;
      this.runnerPipes[i].clear();
      this.runnerDamp[i] = 0;
    }

    this.pulseWidthDeg = p.pulseWidthDeg ?? 46;
    this.pulseSharpness = p.pulseSharpness ?? 1.6;
    this.rotaryMode = Boolean(p.rotaryMode);
    this.rotaryBrap = p.rotaryBrap ?? 0;
    this.brapStyle = p.brapStyle || 'standard';
    this.brapCutoffRpm = p.brapCutoffRpm ?? 3400;
    this.tailDelayMs = p.tailDelayMs ?? 4.8;
    this.pipeFeedback = clamp(p.pipeFeedback ?? 0.42, 0.05, 0.68);
    this.pipeDispersion = clamp(p.pipeDispersion ?? 0.36, 0.05, 0.64);
    this.drive = clamp(p.drive ?? 2.6, 1.2, 5.0);
    this.intakeLevel = p.intakeLevel ?? 0.48;
    this.intakePipeMs = clamp(p.intakePipeMs ?? 1.85, 0.65, 6.5);
    this.mechNoiseLevel = clamp(p.mechNoiseLevel ?? 0.22, 0.02, 0.75);
    this.offLoadHollow = clamp(p.offLoadHollow ?? 0.68, 0.1, 1.3);
    this.ignitionJitterDeg = clamp(p.ignitionJitterDeg ?? 1.6, 0.2, 5.5);
    this.exhaustCrack = p.exhaustCrack ?? 0.55;
    this.overrunToneHz = p.overrunToneHz ?? 380;
    this.overrunRate = p.overrunRate ?? 1.0;
    this.turboWhine = p.turboWhine ?? 0;
    this.subBassGain = p.subBassGain ?? 0.45;

    this.helmholtzHz = p.helmholtzHz ?? (this.bankDelayMsA > 3.0 ? 95 : 148);
    this.helmholtzQ = p.helmholtzQ ?? 2.3;
    this.helmholtzGain = p.helmholtzGain ?? 0.28;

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
      // Keep harmonic resonator subtle & organic (waveguide + IR carries the realism!)
      this.harmonicLevel = clamp(hr.level * 0.52, 0, 0.36);
      this.harmonicRpmExp = hr.rpmCurveExp ?? 1.3;
      this.harmonicBrightness = clamp(hr.brightness ?? 0.75, 0, 1.2);
      for (let i = 0; i < 4; i++) {
        this.harmonicOrders[i] = i < this.harmonicCount ? hr.orders[i] : 0;
        this.harmonicGains[i] = i < this.harmonicCount ? (hr.gains?.[i] ?? 0.25) : 0;
      }
    } else {
      this.harmonicCount = 0;
      this.harmonicLevel = 0;
    }

    this.collectorPipeA.clear();
    this.collectorPipeB.clear();
    this.tailPipe.clear();
    this.intakePipe.clear();
    this.allpass1.clear();
    this.allpass2.clear();
    this.allpass3.clear();
    this.allpass4.clear();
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
    if (Number.isFinite(msg.micPerspective)) {
      this.targetMicPerspective = clamp(msg.micPerspective, 0, 1);
    }
    if (Number.isFinite(msg.dopplerRatio)) {
      this.targetDoppler = clamp(msg.dopplerRatio, 0.55, 1.85);
      if (msg.snapDoppler) this.dopplerRatio = this.targetDoppler;
    }
  }

  triggerShift(rpmFrac = 0.7, isDownshift = false) {
    this.shiftThumpEnv = isDownshift ? 0.44 : 0.36;
    this.shiftThumpPhase = 0;
    if (rpmFrac > 0.38 && this.exhaustCrack > 0.15) {
      this.shiftPopEnv = clamp(0.48 + rpmFrac * 0.78, 0.3, 1.2) * this.exhaustCrack;
      this.overrunEnergy = Math.max(this.overrunEnergy, rpmFrac * 0.72);
    }
  }

  _updateFilters(rpmFrac, throttle, loadEnv) {
    const sr = this.sr;
    const dop = this.dopplerRatio;
    const firingHz = (this.rpm / 120) * this.cylCount * dop;
    const isLowRpmEngine = this.revLimit <= 500;

    // 1. Exhaust Body & Helmholtz Muffler Chamber
    const fBody = isLowRpmEngine
      ? clamp((115 + loadEnv * 185 + rpmFrac * 140) * dop, 70, 1600)
      : clamp((220 + loadEnv * 440) * dop + firingHz * (1.15 + 0.45 * loadEnv), 120, 5200);
    this.svfBody.setParams(fBody, 0.82, sr);

    const fHelm = clamp((this.helmholtzHz * (0.92 + 0.24 * rpmFrac)) * dop, 55, 420);
    this.svfHelmholtz.setParams(fHelm, this.helmholtzQ, sr);

    // 2. Triple Exhaust Manifold Formants (shift warmer/darker on off-load, sharper/brighter on full load!)
    const f1 = clamp((this.formant1Base + this.formant1Rpm * rpmFrac + loadEnv * (isLowRpmEngine ? 95 : 290)) * dop, 70, 7600);
    const f2 = clamp((this.formant2Base + this.formant2Rpm * rpmFrac + loadEnv * (isLowRpmEngine ? 190 : 540)) * dop, 200, 12200);
    this.svfFormant1.setParams(f1, this.formant1Q * (0.85 + 0.25 * loadEnv), sr);
    this.svfFormant2.setParams(f2, this.formant2Q * (0.82 + 0.30 * loadEnv), sr);
    if (this.formant3Enabled) {
      const f3 = clamp((this.formant3Base + this.formant3Rpm * rpmFrac + loadEnv * 620) * dop, 400, 15200);
      this.svfFormant3.setParams(f3, this.formant3Q, sr);
    }

    // 3. Off-Load Engine-Braking Pipe Resonance (subtle natural coasting character without sudden hollow reverb jumps)
    const fOffLoad = clamp((340 + firingHz * 1.55 + rpmFrac * 860) * dop, 180, 4400);
    this.svfOffLoad.setParams(fOffLoad, 1.55, sr);

    // 4. Dual-Band Intake Plenum / ITB Induction Resonators (dramatically opens as throttle blade opens!)
    const fIn1 = clamp((280 + rpmFrac * 1080 + throttle * 460) * dop, 180, 4800);
    const fIn2 = clamp((1050 + rpmFrac * 2450 + throttle * 980) * dop, 520, 9600);
    this.svfIntake1.setParams(fIn1, 1.45 + throttle * 0.85, sr);
    this.svfIntake2.setParams(fIn2, 2.1 + throttle * 0.75, sr);

    // 5. Supersonic Exhaust Gas Turbulence & Mechanical Valvetrain/Chain Texture
    const fGrit = clamp((380 + rpmFrac * 2400 + loadEnv * 900) * dop, 220, 9800);
    this.svfGasGrit.setParams(fGrit, 1.05, sr);

    const fMech = clamp((2600 + rpmFrac * 3600) * dop, 1200, 11800);
    this.svfMech.setParams(fMech, 1.5, sr);

    this.svfOverrun.setParams(
      clamp((this.overrunToneHz * this.popFreqJitter + rpmFrac * 440) * dop, 160, 2400),
      1.85,
      sr
    );

    // 6. Fan / Turbo BOV / Supercharger Housing Resonators
    if (this.fanSuctionAmt > 0.01) {
      this.svfFan.setParams(clamp((680 + rpmFrac * 1950) * dop, 340, 5800), 2.1, sr);
    }
    if (this.aspirationMode === 1) {
      const bovBase = this.turboSize === 0 ? 3100 : this.turboSize === 2 ? 2150 : 2550;
      this.svfBov.setParams(clamp(bovBase * dop, 900, 8500), 2.3, sr);
    }
    if (this.aspirationMode === 2) {
      const scCenter = clamp((this.rpm / 60) * this.scOrderRatio * 1.48 * dop, 320, 10800);
      this.svfSc.setParams(scCenter, 2.25, sr);
    }
  }

  processBlock(outL, outR) {
    const N = outL.length;
    const sr = this.sr;
    const invSr = this.invSr;

    const rpmAlpha = 1 - Math.exp(-34 * invSr);
    const thrAlpha = 1 - Math.exp(-46 * invSr);
    const loadAttack = 1 - Math.exp(-26 * invSr);
    const loadRelease = 1 - Math.exp(-16 * invSr);
    const spdAlpha = 1 - Math.exp(-18 * invSr);
    const dopAlpha = 1 - Math.exp(-36 * invSr);
    const micAlpha = 1 - Math.exp(-12 * invSr);

    const baseDelaySamplesA = this.bankDelayMsA * 0.001 * sr;
    const baseDelaySamplesB = this.bankDelayMsB * 0.001 * sr;
    const tailBaseSamples = this.tailDelayMs * 0.001 * sr;
    const intakeBaseSamples = this.intakePipeMs * 0.001 * sr;
    const asphaltL = 0.00165 * sr;
    const asphaltR = 0.00225 * sr;

    // Metallic pipe allpass dispersion delay lengths (in samples, scaled gently by exhaust size)
    const pipeScale = clamp(this.tailDelayMs / 4.5, 0.55, 2.2);
    const apD1 = 13 * pipeScale * (sr / 48000);
    const apD2 = 23 * pipeScale * (sr / 48000);
    const apD3 = 37 * pipeScale * (sr / 48000);
    const apD4 = 53 * pipeScale * (sr / 48000);
    const apG = this.pipeDispersion;

    const widthNorm = Math.sqrt(44 / Math.max(18, this.pulseWidthDeg));
    const cylNorm = (1.68 / Math.sqrt(Math.max(2, this.cylCount))) * widthNorm;
    const jitterDegToCycle = 1 / 720;

    for (let n = 0; n < N; n++) {
      this.rpm += (this.targetRpm - this.rpm) * rpmAlpha;
      this.throttle += (this.targetThrottle - this.throttle) * thrAlpha;
      // Physical manifold pressure / combustion load rises quickly on tip-in and drops cleanly on lift-off
      const loadRate = this.throttle >= this.loadEnv ? loadAttack : loadRelease;
      this.loadEnv += (this.throttle - this.loadEnv) * loadRate;
      this.speedKmh += (this.targetSpeedKmh - this.speedKmh) * spdAlpha;
      this.liveBoostBar += (this.targetBoostBar - this.liveBoostBar) * (22 * invSr);
      this.dopplerRatio += (this.targetDoppler - this.dopplerRatio) * dopAlpha;
      this.micPerspective += (this.targetMicPerspective - this.micPerspective) * micAlpha;

      const rpm = this.rpm;
      const dop = this.dopplerRatio;
      const invDop = 1 / dop;
      const revLimit = this.revLimit;
      const isLowRpmEngine = revLimit <= 500;
      const rpmBase = this.idleRpm * 0.85;
      const rpmFrac = clamp((rpm - rpmBase) / Math.max(20, revLimit - rpmBase), 0, 1.08);
      const thr = this.throttle;
      const load = this.loadEnv;
      // Off-load deceleration factor: strongest when lifting off throttle at mid-to-high RPM!
      const offLoadAmt = clamp((1 - load * 1.45) * clamp((rpm - this.idleRpm * 1.18) / Math.max(400, revLimit * 0.35), 0, 1), 0, 1);

      const aspMode = this.aspirationMode;
      const boostNorm = this.maxBoostBar > 0.05 ? clamp(this.liveBoostBar / this.maxBoostBar, 0, 1.2) : 0;
      const aspSharpMult = aspMode === 0 ? 1.14 : aspMode === 1 ? 0.86 : 1.04;
      const aspCrackMult = aspMode === 1 ? (1.18 + 0.25 * boostNorm) : aspMode === 2 ? 1.06 : 0.96;

      if ((this._filterUpdateCounter & 15) === 0) {
        this._updateFilters(rpmFrac, thr, load);
      }
      this._filterUpdateCounter++;

      // ==================== OVERRUN ENERGY & REV-LIMITER IGNITION CUT ====================
      const throttleDrop = this.prevThrottleSlow - thr;
      this.prevThrottleSlow += (thr - this.prevThrottleSlow) * (6.5 * invSr);
      if (throttleDrop > 0.20 && thr < 0.18 && rpmFrac > 0.26) {
        this.overrunEnergy = Math.min(1.0, this.overrunEnergy + throttleDrop * (0.50 + rpmFrac * 0.95) * 0.048);
      }
      this.overrunEnergy *= thr > 0.25 ? Math.exp(-15 * invSr) : Math.exp(-1.55 * invSr);

      if (rpm >= revLimit * 0.988 && thr > 0.18) {
        this.revCutTimer -= invSr;
        if (this.revCutTimer <= 0) {
          this.revCutActive = !this.revCutActive;
          this.revCutTimer = this.revCutActive
            ? (0.020 + this._rand01() * 0.015)
            : (0.016 + this._rand01() * 0.013);
          if (!this.revCutActive && this.exhaustCrack > 0.2) {
            this.shiftPopEnv = Math.max(this.shiftPopEnv, 0.42 * this.exhaustCrack);
          }
        }
      } else {
        this.revCutActive = false;
        this.revCutTimer = 0;
      }

      // ==================== ROTARY PERIPHERAL-PORT OVERLAP STATE ====================
      let brapGate = 1.0;
      let peripheralMisfireProb = 0;
      if (this.rotaryBrap > 0 && rpm < this.brapCutoffRpm) {
        const idleFloor = Math.max(950, this.idleRpm * 0.88);
        const idleAmt = clamp(1 - (rpm - idleFloor) / Math.max(600, this.brapCutoffRpm - idleFloor), 0, 1);
        const brapFreq = (this.brapStyle === 'peripheral' ? 8.6 : 7.5) + (rpm / 1000) * 2.2;
        this.brapLfoPhase += brapFreq * invSr;
        if (this.brapLfoPhase >= 1) {
          this.brapLfoPhase -= 1;
          this.brapCycleAmp = 0.72 + this._rand01() * 0.56;
        }
        if (this.brapStyle === 'peripheral') {
          // Real peripheral-port overlap: probabilistic per-rotor partial misfire + loud rich-charge refire!
          const thrFade = 1 - clamp(thr * 0.72, 0, 0.72);
          peripheralMisfireProb = this.rotaryBrap * idleAmt * thrFade * 0.46;
          const sharpPulse = Math.exp(-this.brapLfoPhase * 4.6) * this.brapCycleAmp;
          const env = clamp(sharpPulse, 0, 1.35);
          const depth = this.rotaryBrap * idleAmt * thrFade;
          brapGate = (1 - depth * 0.62) + depth * 1.10 * env;
        } else {
          const wave = Math.pow(0.5 + 0.5 * Math.cos(this.brapLfoPhase * TWO_PI), 2.2);
          brapGate = 1.0 - this.rotaryBrap * idleAmt * 0.58 * (1 - wave);
        }
      }

      // ==================== 720° CRANKSHAFT & PER-CYLINDER COMBUSTION + INDIVIDUAL RUNNERS ====================
      const cycleHz = (rpm / 120) * dop;
      const dCycle = cycleHz * invSr;
      this.prevCyclePhase = this.cyclePhase;
      this.cyclePhase += dCycle;
      const wrapped = this.cyclePhase >= 1.0;
      if (wrapped) this.cyclePhase -= 1.0;

      // Thermal gas velocity scaling: hot high-RPM exhaust gases travel faster -> shorter physical waveguide transit!
      const heatSpeedScale = (1.0 - 0.14 * rpmFrac - 0.06 * load) * invDop;
      const widthCycle = (this.pulseWidthDeg / 720) * (0.72 + 0.42 * load);
      const invWidth = 1 / Math.max(0.011, widthCycle);

      const pPrev = this.prevCyclePhase;
      const pCur = this.cyclePhase;
      const pressureJitterScale = (1 - rpmFrac * 0.55) * 0.16 + 0.04;
      const angleJitterScale = this.ignitionJitterDeg * (1.25 - 0.80 * rpmFrac) * (1.15 - 0.45 * load) * jitterDegToCycle;

      let bankASum = 0;
      let bankBSum = 0;
      let offLoadSum = 0;
      let intakeSum = 0;
      let activeBlowdownEnergy = 0;

      const white = this._rand();

      for (let c = 0; c < this.cylCount; c++) {
        // Trigger phase includes per-cycle physical ignition/combustion delay jitter!
        let fPhase = this.firingPhases[c] + this.cylNextJitter[c];
        if (fPhase >= 1.0) fPhase -= 1.0;
        else if (fPhase < 0.0) fPhase += 1.0;

        const fired = wrapped
          ? (fPhase >= pPrev || fPhase < pCur)
          : (fPhase >= pPrev && fPhase < pCur);

        if (fired) {
          // Schedule next cycle's combustion timing jitter
          this.cylNextJitter[c] = this._rand() * angleJitterScale;

          const cutThisStroke = this.revCutActive && this._rand01() < 0.78;
          // True peripheral-port misfire: rotor skips combustion, dumps fuel into next stroke -> explosive refire!
          const rotaryMisfire = peripheralMisfireProb > 0.02 && this._rand01() < peripheralMisfireProb;

          if (rotaryMisfire) {
            this.cylMisfireCarry[c] = Math.min(1.65, this.cylMisfireCarry[c] + 0.52);
            // Still emits a weak hollow puff
            this.cylPulseAge[c] = 0;
            this.cylPulseAmp[c] = 0.24 * this.cylGainVar[c];
            this.cylPulseSharp[c] = this.pulseSharpness * 0.7;
            this.cylPulseLoad[c] = 0.05;
          } else if (!cutThisStroke) {
            const refireBoost = 1.0 + this.cylMisfireCarry[c] * 0.85;
            this.cylMisfireCarry[c] = 0;

            this.cylPulseAge[c] = 0;
            const randVar = 1 + this._rand() * pressureJitterScale;
            // True idle vs load vs off-load combustion pressure:
            // At idle, ECU feeds fuel to maintain RPM; on high-RPM off-throttle deceleration, fuel-cut drops combustion!
            const idleMaintain = clamp(1 - (rpm - this.idleRpm * 1.15) / Math.max(450, revLimit * 0.24), 0, 1);
            const effCombustion = Math.max(load, idleMaintain * 0.68);
            const loadPressure = 0.34 + 0.96 * Math.pow(effCombustion, 0.70);
            this.cylPulseAmp[c] = this.cylGainVar[c] * randVar * loadPressure * brapGate * refireBoost;
            this.cylPulseSharp[c] = this.pulseSharpness * aspSharpMult * (0.85 + 0.42 * effCombustion);
            this.cylPulseLoad[c] = effCombustion;

            if (isLowRpmEngine) {
              this.dieselKnockEnv = Math.min(1.6, this.dieselKnockEnv * 0.35 + (0.68 + 0.52 * load) * randVar);
            }
          }
        }

        // Intake valve opening pulse (~270° offset from exhaust blowdown in 720° cycle)
        let inPhase = this.firingPhases[c] + 0.375;
        if (inPhase >= 1.0) inPhase -= 1.0;
        const intakeFired = wrapped
          ? (inPhase >= pPrev || inPhase < pCur)
          : (inPhase >= pPrev && inPhase < pCur);
        if (intakeFired) {
          this.cylIntakeAge[c] = 0;
          this.cylIntakeAmp[c] = this.cylGainVar[c] * (0.88 + this._rand() * 0.20) * (0.12 + 0.98 * Math.pow(thr, 0.85));
        }

        // Evaluate cylinder exhaust blowdown + off-load pumping wave
        let cylExh = 0;
        const age = this.cylPulseAge[c];
        if (age < widthCycle * 2.8) {
          const u = age * invWidth;
          const cLoad = this.cylPulseLoad[c];
          let onPulse;

          if (this.rotaryMode) {
            // Instant peripheral port uncover: supersonic shock edge + crisp scavenging dip + high-freq port ring
            const rise = 1 - Math.exp(-u * 18.0);
            const decay = Math.exp(-u * (2.5 + 0.55 * this.cylPulseSharp[c]));
            const scavenge = -0.36 * Math.exp(-Math.pow((u - 1.12) * 2.3, 2));
            const portRing = 0.22 * Math.sin(u * 11.5) * Math.exp(-u * 3.8);
            onPulse = rise * decay * 2.45 + scavenge + portRing;
          } else {
            // 4-stroke poppet exhaust valve blowdown: sharp supersonic initial crack + pressure tail + scavenging trough
            const a = this.cylPulseSharp[c];
            const shock = Math.exp(-Math.pow((u - 0.14) * (5.2 + 1.4 * a), 2)) * (0.45 + 0.65 * cLoad);
            const rise = Math.pow(Math.min(1, u * 3.6), 1.3);
            const decay = Math.exp(-u * (1.75 + 0.48 * a));
            const scavenge = -0.28 * Math.exp(-Math.pow((u - 1.24) * 2.0, 2));
            onPulse = shock + rise * decay * 2.05 + scavenge;
          }

          // Off-load hollow vacuum-pumping wave (smoother bipolar air puff when fuel is cut on deceleration!)
          const pumpWave = Math.sin(u * Math.PI * 1.18) * Math.exp(-u * 1.45) * 0.92;
          const offBlend = offLoadAmt * (1 - cLoad * 0.85);

          // Pulse-synchronized supersonic gas jet turbulence (gives authentic dry exhaust rip/bark!)
          const gasJet = (this._rand() * 0.34) * Math.exp(-u * 2.6) * (0.28 + 0.92 * cLoad);

          const rawVal = (onPulse * (1 - offBlend * 0.72) + pumpWave * offBlend * 0.85 + gasJet) * this.cylPulseAmp[c];
          cylExh = rawVal;
          offLoadSum += pumpWave * offBlend * this.cylGainVar[c];
          activeBlowdownEnergy += Math.abs(rawVal);

          this.cylPulseAge[c] = age + dCycle;
        }

        // Route EVERY cylinder through its own physical exhaust header runner waveguide!
        const rPipe = this.runnerPipes[c];
        const rDelay = this.cylRunnerMs[c] * 0.001 * sr * heatSpeedScale;
        const rRef = rPipe.readFrac(rDelay);
        const rDamp = this.runnerDamp[c] + (rRef - this.runnerDamp[c]) * 0.38;
        this.runnerDamp[c] = rDamp;
        // Open-end collector reflection inverts pressure phase (-rDamp * runnerFeedback)
        const rOut = cylExh - rDamp * this.runnerFeedback;
        rPipe.write(fastTanh(rOut));

        if (this.firingBanks[c] === 0) bankASum += rOut;
        else bankBSum += rOut;

        // Evaluate independent cylinder intake suction pulse
        const iAge = this.cylIntakeAge[c];
        if (iAge < widthCycle * 1.9) {
          const ui = iAge * invWidth;
          // Sharp throttle-blade suction bark + Helmholtz runner pulse
          const suct = (Math.sin(ui * Math.PI * 0.92) - 0.28 * Math.sin(ui * Math.PI * 2.1)) * Math.exp(-ui * 1.55);
          intakeSum += suct * this.cylIntakeAmp[c];
          this.cylIntakeAge[c] = iAge + dCycle;
        }
      }

      bankASum *= cylNorm;
      bankBSum *= cylNorm;
      offLoadSum *= cylNorm;
      intakeSum *= cylNorm;

      // ==================== SUB-BASS CYLINDER BLOCK VIBRATION / MARINE DIESEL KNOCK ====================
      let crankSub;
      if (isLowRpmEngine) {
        const subHz = clamp((38 + rpmFrac * 48) * dop, 28, 140);
        this.crankSubPhase += subHz * invSr;
        if (this.crankSubPhase >= 1) this.crankSubPhase -= 1;
        const knockHz = clamp((72 + rpmFrac * 95 + load * 40) * dop, 48, 280);
        this.dieselKnockPhase += knockHz * invSr;
        if (this.dieselKnockPhase >= 1) this.dieselKnockPhase -= 1;
        const knockWave =
          (Math.sin(this.dieselKnockPhase * TWO_PI) * 0.68 +
            Math.sin(this.dieselKnockPhase * TWO_PI * 2.02) * 0.32 +
            white * 0.22) *
          this.dieselKnockEnv;
        this.dieselKnockEnv *= Math.exp(-(14 + rpmFrac * 18) * invSr);
        const throb = 0.45 + 0.55 * Math.min(1.2, this.dieselKnockEnv);
        crankSub =
          (Math.sin(this.crankSubPhase * TWO_PI) * 0.75 +
            Math.sin(this.crankSubPhase * TWO_PI * 2.0) * 0.32) *
            this.subBassGain *
            (0.45 + 0.55 * load) *
            throb +
          knockWave * 0.85;
        bankASum += knockWave * 0.42;
        bankBSum += knockWave * 0.38;
      } else {
        // Keep physical block vibration strictly sub-fundamental & pulse-weighted (avoids pure sine hum!)
        const crankFreq = Math.min(580, (rpm / 60) * Math.min(3, this.cylCount * 0.25) * dop);
        this.crankSubPhase += crankFreq * invSr;
        if (this.crankSubPhase >= 1) this.crankSubPhase -= 1;
        const pulseWeight = 0.45 + 0.55 * clamp(activeBlowdownEnergy * cylNorm, 0, 1.4);
        crankSub = Math.sin(this.crankSubPhase * TWO_PI) * this.subBassGain * 0.58 * (0.20 + 0.62 * load) * pulseWeight * brapGate;
      }

      // ==================== EXHAUST OVERRUN BURBLE, CRACKLE & SHOTGUN POPS ====================
      if (this.popCooldown > 0) this.popCooldown -= invSr;
      const effCrack = this.exhaustCrack * aspCrackMult;
      if (this.overrunEnergy > 0.12 && effCrack > 0.15 && this.popCooldown <= 0 && thr < 0.14) {
        const popProb = (14 + 34 * this.overrunEnergy) * effCrack * this.overrunRate * invSr;
        if (this._rand01() < popProb) {
          const isBigBang = this._rand01() < 0.24 * effCrack;
          this.popEnv = (isBigBang ? (0.85 + this._rand01() * 0.65) : (0.30 + this._rand01() * 0.55)) * this.overrunEnergy * effCrack;
          this.popDecay = Math.exp(-((isBigBang ? 18 : 28) + this._rand01() * 24) * invSr);
          this.popCooldown = (0.022 + this._rand01() * 0.056) / Math.max(0.6, this.overrunRate);
          this.popFreqJitter = 0.78 + this._rand01() * 0.48;
        }
      }

      let popSignal = 0;
      if (this.popEnv > 0.001 || this.shiftPopEnv > 0.001) {
        const totalPop = this.popEnv + this.shiftPopEnv;
        const popBurst = white * totalPop;
        popSignal = this.svfOverrun.processBP(popBurst) * 2.55 + popBurst * 0.36;
        this.popEnv *= this.popDecay;
        this.shiftPopEnv *= Math.exp(-21 * invSr);
      }

      // Mechanical sequential / dog-box shift clunk
      let shiftThump = 0;
      if (this.shiftThumpEnv > 0.001) {
        const thumpFreq = 62 + this.shiftThumpEnv * 195;
        this.shiftThumpPhase += thumpFreq * invSr;
        shiftThump = Math.sin(this.shiftThumpPhase * TWO_PI) * this.shiftThumpEnv * 0.68;
        this.shiftThumpEnv *= Math.exp(-28 * invSr);
      }

      // ==================== DUAL-BANK COLLECTORS + X/H-PIPE CROSSOVER + TAILPIPE WAVEGUIDE ====================
      const delayA = baseDelaySamplesA * heatSpeedScale;
      const delayB = baseDelaySamplesB * heatSpeedScale;

      const refA = this.collectorPipeA.readFrac(delayA);
      this.collADamp += (refA - this.collADamp) * 0.32;
      const refB = this.collectorPipeB.readFrac(delayB);
      this.collBDamp += (refB - this.collBDamp) * 0.32;

      // X-Pipe / H-Pipe physical pressure wave crossover between Left & Right cylinder banks!
      const xMix = this.crossoverMix;
      const fedA = bankASum * (1 - xMix * 0.35) + bankBSum * (xMix * 0.35) + this.collBDamp * (xMix * 0.24);
      const fedB = bankBSum * (1 - xMix * 0.35) + bankASum * (xMix * 0.35) + this.collADamp * (xMix * 0.24);

      const inA = fastTanh(fedA + popSignal * 0.48 - this.collADamp * this.pipeFeedback * 0.62);
      this.collectorPipeA.write(inA);
      const inB = fastTanh(fedB + popSignal * 0.48 - this.collBDamp * this.pipeFeedback * 0.62);
      this.collectorPipeB.write(inB);

      // Main tailpipe waveguide with temperature-dependent acoustic transit time
      const collectorMerged = (inA + inB) * 0.62 + crankSub * 0.52;
      const tailDelay = tailBaseSamples * heatSpeedScale;
      const tailRef = this.tailPipe.readFrac(tailDelay);
      this.tailDamp += (tailRef - this.tailDamp) * (0.26 + 0.18 * load);
      const tailRaw = fastTanh((collectorMerged + this.tailDamp * this.pipeFeedback) * (0.86 + 0.38 * load));
      this.tailPipe.write(tailRaw);

      // 4-stage cascaded Allpass Metallic Exhaust Pipe Dispersion (gives unmistakable hard steel/titanium tube character!)
      let dispersed = this.allpass1.process(tailRaw, apD1 * invDop, apG);
      dispersed = this.allpass2.process(dispersed, apD2 * invDop, -apG * 0.92);
      dispersed = this.allpass3.process(dispersed, apD3 * invDop, apG * 0.85);
      dispersed = this.allpass4.process(dispersed, apD4 * invDop, -apG * 0.78);
      const tailWave = tailRaw * 0.58 + dispersed * 0.42;

      // Asymmetric exhaust gas thermal saturation (generates natural even harmonics + biting metallic rasp under WOT!)
      const idleDriveFloor = clamp(1 - (rpm - this.idleRpm * 1.2) / Math.max(400, revLimit * 0.22), 0, 1) * 0.28;
      const loadDrive = this.drive * (0.78 + idleDriveFloor + 0.54 * load) * (0.86 + 0.26 * rpmFrac);
      const driven = fastTanh((tailWave + 0.11 * tailWave * tailWave) * loadDrive);

      // Parallel exhaust acoustic shaping: Body + Helmholtz Muffler + 3 Formants + Off-Load Hollow Cavity
      const bodyBoost = aspMode === 1 ? 1.15 : aspMode === 2 ? 1.08 : 0.96;
      const upperFormBoost = aspMode === 0 ? 1.18 : aspMode === 1 ? 0.80 : 1.04;

      const exhaustBody = this.svfBody.processLP(driven) * 0.76 * bodyBoost;
      const helmholtzBody = this.svfHelmholtz.processBP(tailWave) * this.helmholtzGain * (0.62 + 0.52 * load);
      const form1 = this.svfFormant1.processBP(driven) * this.formant1Gain * (0.58 + 0.62 * load);
      const form2 = this.svfFormant2.processBP(driven) * this.formant2Gain * upperFormBoost * (0.42 + 0.86 * load * (0.42 + 0.58 * rpmFrac));
      const form3 = this.formant3Enabled
        ? this.svfFormant3.processBP(driven) * this.formant3Gain * upperFormBoost * (0.28 + 0.90 * load * (0.34 + 0.66 * rpmFrac))
        : 0;

      // Subtle OFF-LOAD deceleration pipe character (smoothly blended without sudden reverberant switching)
      const offLoadSig =
        this.svfOffLoad.processBP(offLoadSum * 0.75 + tailRaw * 0.30 + white * 0.06) *
        this.offLoadHollow *
        0.42 *
        offLoadAmt *
        (0.45 + 0.55 * rpmFrac);

      // Subtle standing-wave harmonic tube resonance (strictly pulse-envelope & turbulence coupled!)
      let harmonicSig = 0;
      if (this.harmonicLevel > 0.001 && this.harmonicCount > 0) {
        const revHz = (rpm / 60) * dop;
        let hSum = 0;
        const bright = this.harmonicBrightness * (0.35 + 0.65 * load);
        for (let hi = 0; hi < this.harmonicCount; hi++) {
          const hFreq = revHz * this.harmonicOrders[hi];
          if (hFreq < 14200) {
            let ph = this.harmonicPhases[hi] + hFreq * invSr;
            if (ph >= 1) ph -= Math.floor(ph);
            this.harmonicPhases[hi] = ph;
            const s1 = Math.sin(ph * TWO_PI);
            const s2 = bright > 0.05 ? Math.sin(ph * TWO_PI * 2.0) * 0.22 * bright : 0;
            hSum += (s1 + s2) * this.harmonicGains[hi];
          }
        }
        const rpmBlend = Math.pow(clamp(rpmFrac, 0.05, 1.05), this.harmonicRpmExp);
        const cutScale = this.revCutActive ? 0.22 : 1.0;
        const pulseSync = 0.55 + 0.45 * clamp(Math.abs(tailRaw) * 1.4, 0, 1.5);
        harmonicSig =
          fastTanh(hSum * (1.0 + 0.55 * load)) *
          this.harmonicLevel *
          (0.18 + 0.82 * rpmBlend) *
          (0.16 + 0.84 * load) *
          pulseSync *
          brapGate *
          cutScale;
      }

      // Pulse-modulated turbulent exhaust gas roar
      const pulseMod = 0.22 + 0.78 * Math.min(1.6, Math.abs(bankASum + bankBSum));
      const gasGrit = this.svfGasGrit.processBP(white * pulseMod) * (0.06 + 0.26 * load) * (0.40 + 0.70 * rpmFrac);

      // ==================== INDEPENDENT INTAKE PLENUM / ITB WAVEGUIDE ====================
      const inRef = this.intakePipe.readFrac(intakeBaseSamples * invDop);
      this.intakeDamp += (inRef - this.intakeDamp) * 0.35;
      const inWave = fastTanh(intakeSum + this.intakeDamp * 0.38);
      this.intakePipe.write(inWave);

      const intakeAspMult = aspMode === 0 ? 1.56 : aspMode === 2 ? 1.14 : 0.78;
      const throttleOpen = Math.pow(thr, 1.02);
      const intakeRaw = inWave * (0.55 + 1.05 * throttleOpen) + white * (0.22 * throttleOpen * (0.4 + 0.6 * rpmFrac));
      const intakeBark =
        (this.svfIntake1.processBP(intakeRaw) * 0.92 + this.svfIntake2.processBP(intakeRaw) * 0.74) *
        this.intakeLevel *
        intakeAspMult *
        (0.08 + 0.92 * throttleOpen);

      // ==================== MECHANICAL VALVETRAIN / CHAIN / INJECTOR TEXTURE ====================
      // High-frequency mechanical whir & subtle cam-lobe tick (removes sterile synth smoothness!)
      const mechHz = clamp((rpm / 60) * this.cylCount * 0.5 * dop, 15, 2200);
      this.mechTickPhase += mechHz * invSr;
      if (this.mechTickPhase >= 1) this.mechTickPhase -= 1;
      const mechPulse = 0.55 + 0.45 * Math.exp(-this.mechTickPhase * 6.0);
      const mechSig =
        this.svfMech.processBP(white * mechPulse) *
        this.mechNoiseLevel *
        0.16 *
        (0.35 + 0.65 * rpmFrac) *
        (0.70 + 0.30 * load);

      // ==================== FORCED INDUCTION (TB SPOOL+BOV vs SC BYPASS-VALVE TWIN-SCREW) ====================
      let fiSig = 0;
      if (aspMode === 1) {
        const prevBoost = this.turboBoost;
        const boostScale = clamp(this.liveBoostBar / 1.4, 0, 3.6);
        this.turboBoost += (boostScale - this.turboBoost) * (12 * invSr);
        const multiAmt = 1 + ((this.chargerCount || 1) - 1) * 0.14;

        if (prevBoost > 0.22 && thr < 0.12 && this.bovEnv < 0.08) {
          this.bovEnv = clamp((0.28 + prevBoost * 0.45) * multiAmt, 0.25, 1.35);
          this.bovFlutterPhase = 0;
        }

        const baseHz = this.turboSize === 0 ? 2550 : this.turboSize === 3 ? 1450 : this.turboSize === 2 ? 1750 : 2100;
        const spanHz = this.turboSize === 0 ? 3400 : this.turboSize === 3 ? 6200 : this.turboSize === 2 ? 4850 : 3950;
        const turboHz = clamp((baseHz + Math.min(2.4, this.turboBoost) * spanHz * 0.62 + rpmFrac * 1450) * dop, 650, 13500);
        this.turboPhase += turboHz * invSr;
        if (this.turboPhase >= 1) this.turboPhase -= 1;

        const turbineTone = Math.sin(this.turboPhase * TWO_PI) * 0.72 + Math.sin(this.turboPhase * TWO_PI * 2.008) * 0.28;
        const boostPresence = clamp(this.turboBoost * (0.45 + 0.55 * thr) * multiAmt, 0, 2.0);
        const turboWhoosh = this.svfBov.processBP(white) * boostPresence * 0.11;
        fiSig = turbineTone * boostPresence * 0.088 + turboWhoosh;

        if (this.bovEnv > 0.002) {
          const flutterHz = this.turboSize === 0 ? 24.0 : this.turboSize === 3 ? 10.5 : this.turboSize === 2 ? 13.5 : 17.5;
          const bovDecay = this.turboSize === 0 ? 11.0 : this.turboSize === 3 ? 4.4 : this.turboSize === 2 ? 5.6 : 7.8;
          this.bovFlutterPhase += flutterHz * invSr;
          const flutter = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(this.bovFlutterPhase * TWO_PI), 1.6);
          fiSig += this.svfBov.processBP(white) * this.bovEnv * flutter * 0.74;
          this.bovEnv *= Math.exp(-bovDecay * invSr);
        }
      } else if (aspMode === 2) {
        // SUPERCHARGER with physical Bypass Valve!
        // At light/off throttle, bypass valve opens -> quiet gear hum;
        // On tip-in, bypass valve slams shut -> immediate, piercing twin-screw rotor scream!
        this.turboBoost = 0;
        this.bovEnv = 0;
        const targetClosed = clamp((thr - 0.10) / 0.38, 0, 1);
        const bypassRate = targetClosed > this.scBypassClosed ? (28 * invSr) : (18 * invSr);
        this.scBypassClosed += (targetClosed - this.scBypassClosed) * bypassRate;

        const multiAmt = 1 + ((this.chargerCount || 1) - 1) * 0.14;
        const scBarNorm = clamp((this.maxBoostBar || 0.9) / 1.0, 0.25, 1.55);
        const scFundamental = clamp((rpm / 60) * this.scOrderRatio * dop, 140, 9200);
        this.scPhase1 += scFundamental * invSr;
        if (this.scPhase1 >= 1) this.scPhase1 -= 1;
        this.scPhase2 += (scFundamental * 2.004) * invSr;
        if (this.scPhase2 >= 1) this.scPhase2 -= 1;
        this.scPhase3 += (scFundamental * 3.011) * invSr;
        if (this.scPhase3 >= 1) this.scPhase3 -= 1;
        this.scPhase4 += (scFundamental * 4.019) * invSr;
        if (this.scPhase4 >= 1) this.scPhase4 -= 1;
        this.scSubPhase += (scFundamental * 0.5) * invSr;
        if (this.scSubPhase >= 1) this.scSubPhase -= 1;

        const hMix = this.scHarmonicMix;
        const rawSc =
          Math.sin(this.scPhase1 * TWO_PI) * 0.64 +
          Math.sin(this.scPhase2 * TWO_PI) * (0.28 + 0.44 * hMix) +
          Math.sin(this.scPhase3 * TWO_PI) * (0.08 + 0.32 * hMix) +
          Math.sin(this.scPhase4 * TWO_PI) * (0.02 + 0.16 * hMix) +
          Math.sin(this.scSubPhase * TWO_PI) * 0.12 +
          white * (this.scAirRush * (0.18 + 0.82 * this.scBypassClosed));

        const scFiltered = this.svfSc.processBP(rawSc) * 1.52 + rawSc * 0.40;
        const scLoad = 0.06 + 0.94 * Math.pow(this.scBypassClosed, 0.72);
        const scVol = 0.098 * this.scWhineGain * scBarNorm * multiAmt * scLoad * (0.34 + 0.66 * rpmFrac);
        fiSig = fastTanh(scFiltered * 1.28) * scVol;
      } else {
        this.turboBoost *= Math.exp(-10 * invSr);
        this.bovEnv *= Math.exp(-15 * invSr);
        this.scBypassClosed *= Math.exp(-12 * invSr);
      }

      // ==================== RACING GEARBOX WHINE & OVERRUN DRIVETRAIN COAST WHIR ====================
      let gearboxSig = 0;
      const effGearWhine = Math.max(this.gearboxWhineAmt, offLoadAmt * 0.18);
      if (effGearWhine > 0.01 && this.speedKmh > 12 && this.gear > 0) {
        const spdNorm = clamp(this.speedKmh / 320, 0, 1.4);
        const whineHz = clamp((320 + spdNorm * 2450 + this.gear * 95) * dop, 180, 7600);
        this.gearWhinePhase += whineHz * invSr;
        if (this.gearWhinePhase >= 1) this.gearWhinePhase -= 1;
        this.gearWhinePhase2 += (whineHz * 1.502) * invSr;
        if (this.gearWhinePhase2 >= 1) this.gearWhinePhase2 -= 1;

        const loadAmt = 0.30 + 0.70 * Math.max(thr, offLoadAmt * 0.65);
        const gearVol = effGearWhine * 0.046 * Math.min(1, this.speedKmh / 90) * loadAmt;
        gearboxSig = (Math.sin(this.gearWhinePhase * TWO_PI) * 0.72 + Math.sin(this.gearWhinePhase2 * TWO_PI) * 0.28) * gearVol;
      }

      // ==================== X2014 ACTIVE REAR SUCTION FAN TURBINE ====================
      let fanSig = 0;
      if (this.fanSuctionAmt > 0.01) {
        const fanBaseHz = clamp((420 + rpmFrac * 1850) * dop, 240, 6400);
        this.fanPhase1 += fanBaseHz * invSr;
        if (this.fanPhase1 >= 1) this.fanPhase1 -= 1;
        this.fanPhase2 += (fanBaseHz * 2.02) * invSr;
        if (this.fanPhase2 >= 1) this.fanPhase2 -= 1;

        const fanWhoosh = this.svfFan.processBP(white) * (0.14 + 0.24 * rpmFrac);
        const fanTurbine = (Math.sin(this.fanPhase1 * TWO_PI) * 0.65 + Math.sin(this.fanPhase2 * TWO_PI) * 0.35) * (0.04 + 0.08 * rpmFrac);
        fanSig = (fanWhoosh + fanTurbine) * this.fanSuctionAmt;
      }

      // ==================== PERSPECTIVE-AWARE DUAL-MIC MIX (REAR EXHAUST vs FRONT INTAKE) ====================
      const frontMic = this.micPerspective; // 0 = Rear Chase/TV, 1 = Hood/Bumper Engine-Bay
      const exhaustMix = 1.0 - 0.14 * frontMic;
      const intakeMix = 0.85 + 0.85 * frontMic;
      const fiMix = 0.94 + 0.44 * frontMic;
      const mechMix = 0.80 + 0.85 * frontMic;

      const masterDyn = 0.66 + 0.22 * rpmFrac + 0.28 * load + 0.08 * offLoadAmt;

      const exhaustStem =
        (exhaustBody + helmholtzBody + form1 + form2 + form3 + harmonicSig + gasGrit + offLoadSig) * exhaustMix;
      const frontStem = intakeBark * intakeMix + mechSig * mechMix;

      const monoCore =
        (exhaustStem + frontStem) * masterDyn +
        popSignal * (0.44 * exhaustMix) +
        shiftThump +
        fiSig * fiMix +
        gearboxSig * (0.85 + 0.35 * frontMic) +
        fanSig;

      // Natural stereo width from Left/Right exhaust bank asymmetry + track asphalt reflection
      const bankDiff = (inA - inB) * 0.16 * masterDyn * exhaustMix;
      const dryL = monoCore + bankDiff;
      const dryR = monoCore - bankDiff;

      const reflL = this.asphaltDelayL.readFrac(asphaltL);
      const reflR = this.asphaltDelayR.readFrac(asphaltR);
      this.asphaltDelayL.write(dryL);
      this.asphaltDelayR.write(dryR);

      const sL = fastTanh((dryL + reflR * 0.12) * 0.72);
      const sR = fastTanh((dryR + reflL * 0.12) * 0.72);

      // Clean 1-pole DC blocker (~15 Hz)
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
      const outR = output.length > 1 ? output[1] : outL;
      this.core.processBlock(outL, outR);
      return true;
    }
  }

  registerProcessor('engine-physical-processor', EngineWorkletProcessor);
}
