import { getEngineSoundProfile } from './EngineSoundProfiles.js';

/**
 * Real-Time Web Audio API Motorsport Sound Synthesizer
 * - 4-oscillator firing-order harmonic engine core using custom Fourier PeriodicWaves
 * - Dedicated tuning for V10 high-frequency metallic howl, V12 dual-bank symphony,
 *   and 4-Rotor (787B) peripheral-port idle brap + banshee wail
 * - Exhaust formant filters, load-reactive waveshaper, combustion noise, turbo whine,
 *   rev-limiter sputter, gear shift clunk/backfire pop, tire squeal (dry/wet), and wind rush
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.initialized = false;
    this.muted = false;
    this.masterVolume = 0.42;
    this.active = false; // ramps smoothly down when paused / on menus

    this.engineTypeId = 'V8';
    this.profile = getEngineSoundProfile(this.engineTypeId);
    this.waves = {};

    this.oscs = [];
    this.oscGains = [];
    this.prevThrottle = 0;
    this.revCutPhase = 0;
    this.brapPhase = 0;
  }

  /**
   * Lazily initializes or resumes AudioContext on the first user gesture.
   */
  unlock() {
    if (!this.initialized) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this._buildGraph();
      this.initialized = true;
      this.setEngineType(this.engineTypeId);
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._syncMasterGain();
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setActive(active) {
    this.active = Boolean(active);
    this._syncMasterGain();
  }

  _syncMasterGain() {
    if (!this.initialized || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.muted || !this.active ? 0.0001 : this.masterVolume;
    this.masterGain.gain.setTargetAtTime(target, now, 0.04);
  }

  _createPeriodicWaves() {
    const makeWave = (harmonics) => {
      const real = new Float32Array(harmonics.length + 1);
      const imag = new Float32Array(harmonics.length + 1);
      for (let i = 0; i < harmonics.length; i++) {
        imag[i + 1] = harmonics[i];
      }
      return this.ctx.createPeriodicWave(real, imag, { disableNormalization: false });
    };

    this.waves = {
      piston_raspy: makeWave([1.0, 0.62, 0.48, 0.32, 0.25, 0.16, 0.12, 0.08]),
      smooth_sport: makeWave([1.0, 0.72, 0.42, 0.24, 0.14, 0.09, 0.05]),
      boxer_rumble: makeWave([1.0, 0.85, 0.35, 0.28, 0.12, 0.08]),
      v8_muscle: makeWave([1.0, 0.78, 0.56, 0.36, 0.26, 0.14, 0.09]),
      metallic_scream: makeWave([0.9, 0.82, 0.65, 0.48, 0.36, 0.24, 0.18, 0.12, 0.08]),
      // V10: Piercing metallic high-frequency overtone emphasis
      v10_scream: makeWave([0.85, 0.95, 0.78, 0.52, 0.44, 0.28, 0.22, 0.15, 0.11, 0.07]),
      // V12: Pure operatic high-symmetry harmonic spectrum
      v12_symphony: makeWave([1.0, 0.84, 0.58, 0.34, 0.20, 0.12, 0.07, 0.04]),
      // 2-Rotor: Narrow sharp exhaust port blowdown
      rotary_pulse: makeWave([0.75, 0.92, 0.85, 0.70, 0.55, 0.42, 0.32, 0.24, 0.18, 0.12]),
      // 4-Rotor (787B 26B): Razor-sharp peripheral-port apex harmonic comb!
      rotary_4r_banshee: makeWave([0.65, 1.0, 0.92, 0.86, 0.68, 0.58, 0.46, 0.36, 0.28, 0.22, 0.16, 0.12, 0.08]),
    };
  }

  _makeSaturationCurve(amount = 2.6) {
    const samples = 512;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      // Asymmetric warm exhaust saturation (adds even-order harmonic richness)
      curve[i] = Math.tanh((x + 0.08 * x * x) * amount);
    }
    return curve;
  }

  _createNoiseBuffer(seconds = 2.0) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  _buildGraph() {
    this._createPeriodicWaves();
    const noiseBuffer = this._createNoiseBuffer(2.5);

    // Master output chain: Compressor -> MasterGain -> Destination
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -10;
    this.compressor.knee.value = 14;
    this.compressor.ratio.value = 4.5;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.08;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0001;
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    // ==================== ENGINE BUS ====================
    this.enginePreGain = this.ctx.createGain();
    this.enginePreGain.gain.value = 0.45;

    // 4 Firing-Order Oscillators
    this.oscs = [];
    this.oscGains = [];
    for (let i = 0; i < 4; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.frequency.value = 80;
      g.gain.value = 0.25;
      osc.connect(g);
      g.connect(this.enginePreGain);
      osc.start();
      this.oscs.push(osc);
      this.oscGains.push(g);
    }

    // Combustion & Exhaust Air Grit Noise Layer
    const combNoise = this.ctx.createBufferSource();
    combNoise.buffer = noiseBuffer;
    combNoise.loop = true;
    this.combFilter = this.ctx.createBiquadFilter();
    this.combFilter.type = 'bandpass';
    this.combFilter.frequency.value = 420;
    this.combFilter.Q.value = 1.2;
    this.combGain = this.ctx.createGain();
    this.combGain.gain.value = 0.08;
    combNoise.connect(this.combFilter);
    this.combFilter.connect(this.combGain);
    this.combGain.connect(this.enginePreGain);
    combNoise.start();

    // Exhaust Saturation Waveshaper
    this.shaper = this.ctx.createWaveShaper();
    this.shaper.curve = this._makeSaturationCurve(2.8);
    this.shaper.oversample = '2x';
    this.enginePreGain.connect(this.shaper);

    // Parallel Exhaust Shaping: Low Body + Dual Resonant Manifold Formants
    this.bodyFilter = this.ctx.createBiquadFilter();
    this.bodyFilter.type = 'lowpass';
    this.bodyFilter.frequency.value = 550;
    this.bodyFilter.Q.value = 0.9;
    this.bodyGain = this.ctx.createGain();
    this.bodyGain.gain.value = 0.58;

    this.formant1 = this.ctx.createBiquadFilter();
    this.formant1.type = 'bandpass';
    this.formant1.frequency.value = 800;
    this.formant1.Q.value = 2.4;
    this.formant1Gain = this.ctx.createGain();
    this.formant1Gain.gain.value = 0.65;

    this.formant2 = this.ctx.createBiquadFilter();
    this.formant2.type = 'bandpass';
    this.formant2.frequency.value = 2100;
    this.formant2.Q.value = 3.0;
    this.formant2Gain = this.ctx.createGain();
    this.formant2Gain.gain.value = 0.55;

    this.engineOutGain = this.ctx.createGain();
    this.engineOutGain.gain.value = 0.72;

    this.shaper.connect(this.bodyFilter);
    this.bodyFilter.connect(this.bodyGain);
    this.bodyGain.connect(this.engineOutGain);

    this.shaper.connect(this.formant1);
    this.formant1.connect(this.formant1Gain);
    this.formant1Gain.connect(this.engineOutGain);

    this.shaper.connect(this.formant2);
    this.formant2.connect(this.formant2Gain);
    this.formant2Gain.connect(this.engineOutGain);

    this.engineOutGain.connect(this.compressor);

    // Turbocharger / Induction Whine Oscillator (for W16, W24, F4, etc.)
    this.turboOsc = this.ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 2000;
    this.turboGain = this.ctx.createGain();
    this.turboGain.gain.value = 0.0001;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.compressor);
    this.turboOsc.start();

    // ==================== TIRE SQUEAL BUS ====================
    const tireSrc = this.ctx.createBufferSource();
    tireSrc.buffer = noiseBuffer;
    tireSrc.loop = true;
    this.tireFilter = this.ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.value = 1280;
    this.tireFilter.Q.value = 5.5;
    this.tireGain = this.ctx.createGain();
    this.tireGain.gain.value = 0.0001;
    tireSrc.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.compressor);
    tireSrc.start();

    // ==================== WIND & AERO RUSH BUS ====================
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 380;
    this.windFilter.Q.value = 0.8;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.0001;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.compressor);
    windSrc.start();

    this._noiseBuffer = noiseBuffer;
  }

  setEngineType(engineTypeId) {
    this.engineTypeId = engineTypeId;
    this.profile = getEngineSoundProfile(engineTypeId);

    if (!this.initialized) return;
    const wave = this.waves[this.profile.waveType] || this.waves.piston_raspy;
    const now = this.ctx.currentTime;

    for (let i = 0; i < 4; i++) {
      this.oscs[i].setPeriodicWave(wave);
      this.oscs[i].detune.setValueAtTime(this.profile.detuneCents[i] || 0, now);
      this.oscGains[i].gain.setTargetAtTime(this.profile.gains[i] || 0.2, now, 0.03);
    }

    this.shaper.curve = this._makeSaturationCurve(this.profile.drive || 2.8);
    this.formant1.Q.setTargetAtTime(this.profile.formants[0].q, now, 0.04);
    this.formant2.Q.setTargetAtTime(this.profile.formants[1].q, now, 0.04);
  }

  /**
   * Triggers a crisp mechanical sequential gear-shift clunk + exhaust backfire crackle on high-RPM shifts.
   */
  triggerShiftSound(rpmFrac = 0.7, isDownshift = false) {
    if (!this.initialized || this.muted || !this.active) return;
    const now = this.ctx.currentTime;

    // 1. Mechanical sequential gearbox clunk (short pitched thump)
    const thumpOsc = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thumpOsc.type = 'triangle';
    thumpOsc.frequency.setValueAtTime(isDownshift ? 155 : 125, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(48, now + 0.06);
    thumpGain.gain.setValueAtTime(0.22, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    thumpOsc.connect(thumpGain);
    thumpGain.connect(this.compressor);
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.08);

    // 2. High-RPM exhaust pop / crackle
    if (rpmFrac > 0.55 && this.profile.exhaustCrack > 0.2) {
      const popSrc = this.ctx.createBufferSource();
      popSrc.buffer = this._noiseBuffer;
      const popFilter = this.ctx.createBiquadFilter();
      popFilter.type = 'bandpass';
      popFilter.frequency.setValueAtTime(isDownshift ? 540 : 420, now);
      popFilter.Q.value = 1.6;
      const popGain = this.ctx.createGain();
      const level = 0.28 * this.profile.exhaustCrack * rpmFrac;
      popGain.gain.setValueAtTime(level, now);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      popSrc.connect(popFilter);
      popFilter.connect(popGain);
      popGain.connect(this.compressor);
      popSrc.start(now);
      popSrc.stop(now + 0.1);
    }
  }

  /**
   * Real-time per-frame audio synthesis update driven by live VehiclePhysics telemetry.
   */
  update(telemetry, weather, dt) {
    if (!this.initialized || !this.active) return;
    const now = this.ctx.currentTime;
    const p = this.profile;

    const rpm = Math.max(700, telemetry.rpm || 1000);
    const revLimit = Math.max(5000, telemetry.revLimit || 9000);
    const rpmFrac = Math.max(0, Math.min(1.05, (rpm - 900) / (revLimit - 900)));
    const throttle = Math.max(0, Math.min(1, telemetry.throttle || 0));
    const speedKmh = telemetry.speedKmh || 0;

    // 1. Update 4 firing-order oscillators (clamped safely below Nyquist)
    const revHz = rpm / 60;
    const maxAudioHz = 11500;
    for (let i = 0; i < 4; i++) {
      const freq = Math.min(maxAudioHz, Math.max(24, revHz * p.orders[i]));
      this.oscs[i].frequency.setTargetAtTime(freq, now, 0.015);

      // Upper harmonics swell dynamically with throttle load & high RPM (makes V10/V12/4R howl under load!)
      const harmonicBoost = i >= 2 ? 0.55 + 0.65 * throttle * (0.4 + 0.6 * rpmFrac) : 0.78 + 0.35 * throttle;
      this.oscGains[i].gain.setTargetAtTime(p.gains[i] * harmonicBoost, now, 0.025);
    }

    // 2. Rotary peripheral-port idle "brap-brap-brap" pulse (strongest on R4 787B & R2 13B under 3200 rpm!)
    let brapMod = 1.0;
    if (p.rotaryBrap > 0 && rpm < 3400) {
      const idleFactor = 1 - Math.max(0, (rpm - 1100) / 2300);
      this.brapPhase += dt * (8.5 + (rpm / 1000) * 2.2) * Math.PI * 2;
      const pulse = 0.5 + 0.5 * Math.sin(this.brapPhase);
      brapMod = 1.0 - p.rotaryBrap * idleFactor * 0.42 * (1 - pulse);
    }

    // 3. Rev-limiter fuel-cut stutter near redline
    let revCutMod = 1.0;
    if (rpm >= revLimit * 0.992 && throttle > 0.2) {
      this.revCutPhase += dt * 24 * Math.PI * 2;
      revCutMod = Math.sin(this.revCutPhase) > -0.15 ? 1.0 : 0.18;
    }

    // 4. Exhaust formant filters sweep upward with RPM & open up with throttle
    const f1 = Math.min(6000, p.formants[0].freqBase + p.formants[0].freqRpm * rpmFrac + throttle * 260);
    const f2 = Math.min(9500, p.formants[1].freqBase + p.formants[1].freqRpm * rpmFrac + throttle * 450);
    this.formant1.frequency.setTargetAtTime(f1, now, 0.025);
    this.formant2.frequency.setTargetAtTime(f2, now, 0.025);
    this.formant1Gain.gain.setTargetAtTime(p.formants[0].gain * (0.45 + 0.75 * throttle), now, 0.03);
    this.formant2Gain.gain.setTargetAtTime(p.formants[1].gain * (0.35 + 0.90 * throttle * (0.5 + 0.5 * rpmFrac)), now, 0.03);

    // Warm low-end exhaust body & combustion noise
    const bodyCutoff = 320 + rpmFrac * 780 + throttle * 420;
    this.bodyFilter.frequency.setTargetAtTime(bodyCutoff, now, 0.03);
    this.combFilter.frequency.setTargetAtTime(280 + rpmFrac * 1400, now, 0.03);
    this.combGain.gain.setTargetAtTime((0.03 + 0.14 * throttle) * (0.45 + 0.55 * rpmFrac), now, 0.03);

    // Overall engine loudness rises dramatically with RPM + throttle load
    const engineVol = (0.28 + 0.36 * rpmFrac + 0.38 * throttle) * brapMod * revCutMod;
    this.engineOutGain.gain.setTargetAtTime(engineVol, now, 0.02);

    // Exhaust overrun crackle when lifting suddenly off high-RPM throttle
    if (this.prevThrottle > 0.65 && throttle < 0.12 && rpmFrac > 0.58) {
      this.triggerShiftSound(rpmFrac * 0.75, true);
    }
    this.prevThrottle = throttle;

    // 5. Turbocharger spool whine (W16, W24, F4, R2, etc.)
    if (p.turboWhine > 0) {
      const turboFreq = 1800 + rpmFrac * 3400 + throttle * 1100;
      const turboLevel = p.turboWhine * 0.075 * throttle * Math.max(0.1, rpmFrac);
      this.turboOsc.frequency.setTargetAtTime(turboFreq, now, 0.04);
      this.turboGain.gain.setTargetAtTime(turboLevel, now, 0.05);
    } else {
      this.turboGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }

    // 6. Tire Squeal (dry screech vs wet water spray hiss)
    const slipUtil = telemetry.maxSlipUtil || 0;
    const isWet = (weather?.wetness || 0) > 0.35;
    const slipOver = Math.max(0, slipUtil - 0.82);
    const speedFactor = Math.min(1, speedKmh / 35);
    const tireLevel = Math.min(0.32, slipOver * 0.45 * speedFactor);
    const tireFreq = isWet ? 2400 + Math.min(1200, speedKmh * 5) : 1120 + Math.min(480, slipOver * 420);
    this.tireFilter.frequency.setTargetAtTime(tireFreq, now, 0.04);
    this.tireFilter.Q.setTargetAtTime(isWet ? 1.4 : 6.2, now, 0.05);
    this.tireGain.gain.setTargetAtTime(Math.max(0.0001, tireLevel), now, 0.03);

    // 7. Aerodynamic Wind & Road Rush above 60 km/h
    const windFrac = Math.max(0, (speedKmh - 50) / 280);
    const windLevel = Math.min(0.24, Math.pow(windFrac, 1.55) * 0.22);
    this.windFilter.frequency.setTargetAtTime(260 + windFrac * 720, now, 0.05);
    this.windGain.gain.setTargetAtTime(Math.max(0.0001, windLevel), now, 0.05);
  }
}
