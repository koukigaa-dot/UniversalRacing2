import {
  buildCircuitReverbIrData,
  buildExhaustIrData,
  buildWallReflectionIrData,
  createAudioBufferFromIr,
  resolveCircuitAcousticStyle,
} from './AcousticImpulseResponses.js';
import { getEngineSoundProfile } from './EngineSoundProfiles.js';

const SPEED_OF_SOUND_MS = 343.0;

/**
 * Computes exact acoustic Doppler pitch multiplier:
 *   f_obs / f_src = (c + v_listener_toward_source) / (c - v_source_toward_listener)
 * Returns > 1.0 when vehicle approaches camera, < 1.0 when receding, and ~1.0 when co-moving.
 */
export function computeDopplerRatio(sourcePos, sourceVel, listenerPos, listenerVel) {
  if (!sourcePos || !listenerPos) return 1.0;
  const dx = listenerPos.x - sourcePos.x;
  const dy = listenerPos.y - sourcePos.y;
  const dz = listenerPos.z - sourcePos.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.05) return 1.0;

  const invD = 1 / dist;
  const ux = dx * invD;
  const uy = dy * invD;
  const uz = dz * invD;

  // Source velocity projected toward listener (+ = approaching)
  const vSrcToward = (sourceVel?.x || 0) * ux + (sourceVel?.y || 0) * uy + (sourceVel?.z || 0) * uz;
  // Listener velocity projected toward source (+ = approaching)
  const vLisToward = -((listenerVel?.x || 0) * ux + (listenerVel?.y || 0) * uy + (listenerVel?.z || 0) * uz);

  const clampedSrc = Math.max(-220, Math.min(220, vSrcToward));
  const clampedLis = Math.max(-220, Math.min(220, vLisToward));
  const ratio = (SPEED_OF_SOUND_MS + clampedLis) / (SPEED_OF_SOUND_MS - clampedSrc);
  return Math.max(0.55, Math.min(1.85, ratio));
}

const CATEGORY_GEARBOX_WHINE = {
  kei: 0,
  compact: 0,
  sedan: 0,
  suv: 0,
  coupe: 0.05,
  sports: 0.10,
  gt3: 0.48,
  prototype: 0.62,
  formula: 0.56,
  fancar: 0.65,
};

/**
 * Real-Time Web Audio API Motorsport Sound Synthesizer
 * - Primary engine core: 48kHz AudioWorklet Physical Modeling Combustion & Exhaust Waveguide Processor
 *   (discrete per-cylinder 720° firing pulses, uneven V8/Boxer/I3 cadence, dual-bank exhaust headers,
 *    intake plenum bark, hot-exhaust overrun burble/pops, ignition-cut rev limiter, turbo spool + BOV flutter,
 *    straight-cut sequential gearbox whine, and X2014 active rear suction fan turbine)
 * - Automatic seamless fallback to 4-oscillator PeriodicWave synthesizer if AudioWorklet is unavailable (e.g. file://)
 * - Independent Tire Squeal (dry rubber screech / wet spray) and Aerodynamic Wind Rush buses
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.initialized = false;
    this.muted = false;
    this.masterVolume = 0.46;
    this.active = false;

    this.engineTypeId = 'V8';
    this.categoryId = 'sports';
    this.aspiration = 'NA';
    this.turboType = 'mid';
    this.maxBoostBar = 0;
    this.profile = getEngineSoundProfile(this.engineTypeId);
    this.waves = {};

    // AudioWorklet physical synthesizer state
    this.workletReady = false;
    this.workletLoading = false;
    this.workletNode = null;
    this.workletGain = null;
    this.exhaustIrBuffers = new Map();
    this.activeIrPreset = null;
    this.exhaustConvolver = null;
    this.exhaustIrWetGain = null;
    this.workletDryGain = null;
    this.circuitIrBuffers = new Map();
    this.activeCircuitStyle = 'valley_forest';
    this.circuitId = 'suzuka';
    this.circuitSendHP = null;
    this.circuitSendLP = null;
    this.circuitReverbSendGain = null;
    this.circuitReverbConvolver = null;
    this.circuitReverbOutGain = null;
    this.wallReflectSendGain = null;
    this.wallReflectConvolver = null;
    this.wallReflectOutGain = null;
    this.transientEchoBoost = 0;
    this.cameraModeId = 'chase';
    this.micPerspective = 0;

    // Fallback oscillator engine bus
    this.oscs = [];
    this.oscGains = [];
    this.prevThrottle = 0;
    this.revCutPhase = 0;
    this.brapPhase = 0;

    // 3D vehicle-attached spatialization & Doppler state
    this.dopplerRatio = 1.0;
    this.snapDopplerNext = false;
    this.sourceDistanceM = 6.0;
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
      this._initPhysicalWorklet();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  async _initPhysicalWorklet() {
    if (this.workletReady || this.workletLoading || !this.ctx || !this.ctx.audioWorklet) {
      return;
    }
    this.workletLoading = true;
    try {
      const moduleUrl = new URL('./EngineWorkletProcessor.js', import.meta.url);
      await this.ctx.audioWorklet.addModule(moduleUrl);

      const node = new AudioWorkletNode(this.ctx, 'engine-physical-processor', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });

      // Parallel Direct + Physical Exhaust/Muffler Metal Body Convolver IR!
      this.workletDryGain = this.ctx.createGain();
      this.workletDryGain.gain.value = 0.72;

      this.exhaustConvolver = this.ctx.createConvolver();
      this.exhaustConvolver.normalize = false;
      this.exhaustIrWetGain = this.ctx.createGain();
      this.exhaustIrWetGain.gain.value = 0.50;

      // Subtle mastering presence & warm cab low-shelf on physical engine bus
      this.workletLowShelf = this.ctx.createBiquadFilter();
      this.workletLowShelf.type = 'lowshelf';
      this.workletLowShelf.frequency.value = 145;
      this.workletLowShelf.gain.value = 2.6;

      this.workletPresence = this.ctx.createBiquadFilter();
      this.workletPresence.type = 'peaking';
      this.workletPresence.frequency.value = 2350;
      this.workletPresence.Q.value = 0.85;
      this.workletPresence.gain.value = 1.8;

      this.workletGain = this.ctx.createGain();
      this.workletGain.gain.value = 0.0001;

      node.connect(this.workletDryGain);
      this.workletDryGain.connect(this.workletLowShelf);

      node.connect(this.exhaustConvolver);
      this.exhaustConvolver.connect(this.exhaustIrWetGain);
      this.exhaustIrWetGain.connect(this.workletLowShelf);

      this.workletLowShelf.connect(this.workletPresence);
      this.workletPresence.connect(this.workletGain);
      this.workletGain.connect(this.vehicleBus);

      this.workletNode = node;
      this.workletReady = true;
      this._applyExhaustIrForProfile(this.profile);

      // Sync active engine profile immediately and crossfade smoothly from fallback synth to physical AudioWorklet
      this._postWorkletProfile();
      const now = this.ctx.currentTime;
      this.workletGain.gain.setTargetAtTime(1.06, now, 0.05);
      if (this.fallbackBusGain) {
        this.fallbackBusGain.gain.setTargetAtTime(0.0001, now, 0.05);
      }
    } catch (err) {
      console.warn('[SoundEngine] AudioWorklet unavailable, using fallback oscillator synth:', err?.message || err);
    } finally {
      this.workletLoading = false;
    }
  }

  _resolveIrPresetForProfile(profile) {
    if (profile?.irPreset) return profile.irPreset;
    const id = this.engineTypeId || '';
    if (id === 'R4' || id === 'R26B') return 'titanium_race';
    if (id === 'V10' || id === 'V12' || id === 'F6' || id === 'V16' || id === 'W24') return 'titanium_scream';
    if (id === 'V8' || id === 'W16' || id === 'I14') return 'muscle_deep';
    return 'sport_balanced';
  }

  _applyExhaustIrForProfile(profile) {
    if (!this.ctx || !this.exhaustConvolver) return;
    const presetId = this._resolveIrPresetForProfile(profile);
    if (!this.exhaustIrBuffers.has(presetId)) {
      const data = buildExhaustIrData(presetId, this.ctx.sampleRate);
      this.exhaustIrBuffers.set(presetId, createAudioBufferFromIr(this.ctx, data));
    }
    if (this.activeIrPreset !== presetId) {
      this.exhaustConvolver.buffer = this.exhaustIrBuffers.get(presetId);
      this.activeIrPreset = presetId;
    }
    if (this.exhaustIrWetGain) {
      const wet = profile?.irWet ?? 0.50;
      this.exhaustIrWetGain.gain.setTargetAtTime(wet, this.ctx.currentTime, 0.03);
    }
  }

  setCameraMode(cameraModeId) {
    this.cameraModeId = cameraModeId || 'chase';
    if (this.cameraModeId === 'hood' || this.cameraModeId === 'bumper') {
      this.micPerspective = 0.85;
    } else if (this.cameraModeId === 'replay_tv') {
      this.micPerspective = 0.14;
    } else if (this.cameraModeId === 'garage') {
      this.micPerspective = 0.25;
    } else {
      this.micPerspective = 0.0;
    }
  }

  /**
   * Switches the circuit-wide outdoor reverb & distant hillside/stadium echo IR to match the loaded venue.
   */
  setCircuitAcousticProfile(circuitId) {
    this.circuitId = circuitId || 'suzuka';
    const style = resolveCircuitAcousticStyle(this.circuitId);
    this.activeCircuitStyle = style;
    if (!this.initialized || !this.ctx || !this.circuitReverbConvolver) return;
    if (!this.circuitIrBuffers.has(style)) {
      const data = buildCircuitReverbIrData(style, this.ctx.sampleRate);
      this.circuitIrBuffers.set(style, createAudioBufferFromIr(this.ctx, data));
    }
    this.circuitReverbConvolver.buffer = this.circuitIrBuffers.get(style);
  }

  _postWorkletProfile() {
    if (!this.workletReady || !this.workletNode) return;
    this.workletNode.port.postMessage({
      type: 'profile',
      profile: this.profile,
    });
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

  setVehicleCategory(categoryId) {
    this.categoryId = categoryId || 'sports';
  }

  setAspiration(aspiration = 'NA', turboType = 'mid', maxBoostBar = 0) {
    this.aspiration = aspiration || 'NA';
    this.turboType = turboType || 'mid';
    this.maxBoostBar = this.aspiration === 'NA' ? 0 : Math.max(0, Number(maxBoostBar) || 0);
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
      v10_scream: makeWave([0.85, 0.95, 0.78, 0.52, 0.44, 0.28, 0.22, 0.15, 0.11, 0.07]),
      v12_symphony: makeWave([1.0, 0.84, 0.58, 0.34, 0.20, 0.12, 0.07, 0.04]),
      rotary_pulse: makeWave([0.75, 0.92, 0.85, 0.70, 0.55, 0.42, 0.32, 0.24, 0.18, 0.12]),
      rotary_4r_banshee: makeWave([0.65, 1.0, 0.92, 0.86, 0.68, 0.58, 0.46, 0.36, 0.28, 0.22, 0.16, 0.12, 0.08]),
    };
  }

  _makeSaturationCurve(amount = 2.6) {
    const samples = 512;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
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
    this.compressor.threshold.value = -9;
    this.compressor.knee.value = 14;
    this.compressor.ratio.value = 4.2;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.08;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0001;
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    // ==================== 3D VEHICLE SPATIAL BUS (ATTACHED TO CAR + AIR ABSORPTION) ====================
    this.vehicleBus = this.ctx.createGain();
    this.vehicleBus.gain.value = 1.0;

    // Atmospheric high-frequency air-absorption lowpass (bright up close, warm at long TV-camera distance)
    this.airAbsorptionFilter = this.ctx.createBiquadFilter();
    this.airAbsorptionFilter.type = 'lowpass';
    this.airAbsorptionFilter.frequency.value = 18000;
    this.airAbsorptionFilter.Q.value = 0.65;

    this.vehiclePanner = this.ctx.createPanner();
    this.vehiclePanner.panningModel = 'HRTF';
    this.vehiclePanner.distanceModel = 'inverse';
    this.vehiclePanner.refDistance = 8.0;
    this.vehiclePanner.maxDistance = 450;
    this.vehiclePanner.rolloffFactor = 0.85;
    this.vehiclePanner.coneInnerAngle = 360;
    this.vehiclePanner.coneOuterAngle = 360;

    this.vehicleBus.connect(this.airAbsorptionFilter);
    this.airAbsorptionFilter.connect(this.vehiclePanner);
    this.vehiclePanner.connect(this.compressor);

    // ==================== CIRCUIT-WIDE ECHO, GRANDSTAND & WALL REFLECTION BUS ====================
    // Band-shapes the send (250 Hz HP .. 7.8 kHz LP) so roaring exhaust mids/highs & shift bangs
    // soar cleanly across the entire circuit without muddy indoor sub-bass buildup!
    this.circuitSendHP = this.ctx.createBiquadFilter();
    this.circuitSendHP.type = 'highpass';
    this.circuitSendHP.frequency.value = 250;
    this.circuitSendHP.Q.value = 0.7;

    this.circuitSendLP = this.ctx.createBiquadFilter();
    this.circuitSendLP.type = 'lowpass';
    this.circuitSendLP.frequency.value = 7800;
    this.circuitSendLP.Q.value = 0.7;

    // Tap post-airAbsorption (pre-HRTF panner) so the huge outdoor reflections envelop the listener in wide stereo!
    this.airAbsorptionFilter.connect(this.circuitSendHP);
    this.circuitSendHP.connect(this.circuitSendLP);

    // Layer A: Terrain-specific Circuit-Wide Stereo Reverb & Distant Hillside/Grandstand Echo (1.38s – 2.05s)
    this.circuitReverbSendGain = this.ctx.createGain();
    this.circuitReverbSendGain.gain.value = 0.24;

    this.circuitReverbConvolver = this.ctx.createConvolver();
    this.circuitReverbConvolver.normalize = false;
    const initStyle = resolveCircuitAcousticStyle(this.circuitId);
    this.activeCircuitStyle = initStyle;
    const initCircuitBuf = createAudioBufferFromIr(
      this.ctx,
      buildCircuitReverbIrData(initStyle, this.ctx.sampleRate)
    );
    this.circuitIrBuffers.set(initStyle, initCircuitBuf);
    this.circuitReverbConvolver.buffer = initCircuitBuf;

    this.circuitReverbOutGain = this.ctx.createGain();
    this.circuitReverbOutGain.gain.value = 0.92;

    this.circuitSendLP.connect(this.circuitReverbSendGain);
    this.circuitReverbSendGain.connect(this.circuitReverbConvolver);
    this.circuitReverbConvolver.connect(this.circuitReverbOutGain);
    this.circuitReverbOutGain.connect(this.compressor);

    // Layer B: Close Concrete Pit-Wall / Grandstand / Barrier Slapback Reflection (~98 ms)
    this.wallReflectSendGain = this.ctx.createGain();
    this.wallReflectSendGain.gain.value = 0.16;

    this.wallReflectConvolver = this.ctx.createConvolver();
    this.wallReflectConvolver.normalize = false;
    this.wallReflectConvolver.buffer = createAudioBufferFromIr(
      this.ctx,
      buildWallReflectionIrData(this.ctx.sampleRate)
    );

    this.wallReflectOutGain = this.ctx.createGain();
    this.wallReflectOutGain.gain.value = 0.85;

    this.circuitSendLP.connect(this.wallReflectSendGain);
    this.wallReflectSendGain.connect(this.wallReflectConvolver);
    this.wallReflectConvolver.connect(this.wallReflectOutGain);
    this.wallReflectOutGain.connect(this.compressor);

    // ==================== FALLBACK OSCILLATOR ENGINE BUS ====================
    // Automatically muted to 0 once the physical AudioWorklet finishes initializing
    this.fallbackBusGain = this.ctx.createGain();
    this.fallbackBusGain.gain.value = 1.0;
    this.fallbackBusGain.connect(this.vehicleBus);

    this.enginePreGain = this.ctx.createGain();
    this.enginePreGain.gain.value = 0.45;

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

    this.shaper = this.ctx.createWaveShaper();
    this.shaper.curve = this._makeSaturationCurve(2.8);
    this.shaper.oversample = '2x';
    this.enginePreGain.connect(this.shaper);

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

    this.engineOutGain.connect(this.fallbackBusGain);

    this.turboOsc = this.ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 2000;
    this.turboGain = this.ctx.createGain();
    this.turboGain.gain.value = 0.0001;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.fallbackBusGain);
    this.turboOsc.start();

    // ==================== TIRE SQUEAL BUS (DUAL-BAND RUBBER SCREECH / WET SPRAY) ====================
    const tireSrc = this.ctx.createBufferSource();
    tireSrc.buffer = noiseBuffer;
    tireSrc.loop = true;
    this.tireFilter = this.ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.value = 1280;
    this.tireFilter.Q.value = 5.5;
    this.tireFilter2 = this.ctx.createBiquadFilter();
    this.tireFilter2.type = 'bandpass';
    this.tireFilter2.frequency.value = 2350;
    this.tireFilter2.Q.value = 4.2;
    this.tireGain = this.ctx.createGain();
    this.tireGain.gain.value = 0.0001;
    this.tireGain2 = this.ctx.createGain();
    this.tireGain2.gain.value = 0.0001;

    tireSrc.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.vehicleBus);

    tireSrc.connect(this.tireFilter2);
    this.tireFilter2.connect(this.tireGain2);
    this.tireGain2.connect(this.vehicleBus);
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

    // Update physical AudioWorklet engine profile & exhaust body convolver IR
    this._applyExhaustIrForProfile(this.profile);
    this._postWorkletProfile();

    // Keep fallback oscillator bus synchronized too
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

    // Pulse the circuit-wide echo send on shift bangs & downshift blips so they ring out across the track!
    if (rpmFrac > 0.35) {
      this.transientEchoBoost = Math.min(0.45, Math.max(this.transientEchoBoost, 0.22 + rpmFrac * 0.22));
    }

    if (this.workletReady && this.workletNode) {
      // Inject directly into the physical exhaust waveguide so shift bangs resonate inside the exhaust pipe!
      this.workletNode.port.postMessage({
        type: 'shift',
        rpmFrac,
        isDownshift,
      });
      return;
    }

    const now = this.ctx.currentTime;
    const thumpOsc = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thumpOsc.type = 'triangle';
    thumpOsc.frequency.setValueAtTime(isDownshift ? 155 : 125, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(48, now + 0.06);
    thumpGain.gain.setValueAtTime(0.22, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    thumpOsc.connect(thumpGain);
    thumpGain.connect(this.vehicleBus);
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.08);

    if (rpmFrac > 0.55 && this.profile.exhaustCrack > 0.2) {
      const popSrc = this.ctx.createBufferSource();
      popSrc.buffer = this._noiseBuffer;
      const popFilter = this.ctx.createBiquadFilter();
      popFilter.type = 'bandpass';
      popFilter.frequency.setValueAtTime((isDownshift ? 540 : 420) * this.dopplerRatio, now);
      popFilter.Q.value = 1.6;
      const popGain = this.ctx.createGain();
      const level = 0.28 * this.profile.exhaustCrack * rpmFrac;
      popGain.gain.setValueAtTime(level, now);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      popSrc.connect(popFilter);
      popFilter.connect(popGain);
      popGain.connect(this.vehicleBus);
      popSrc.start(now);
      popSrc.stop(now + 0.1);
    }
  }

  /**
   * Synthesizes a realistic double-crack N-wave Sonic Boom (bow shock + tail shock + sub-bass ground rumble)
   * when breaking Mach 1.0 (or when passing a trackside TV camera at supersonic speed!).
   */
  triggerSonicBoom(intensity = 1.0) {
    if (!this.initialized || !this.ctx || !this.active || this.muted) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const amp = Math.max(0.25, Math.min(1.4, intensity));
    const dest = this.masterGain || this.ctx.destination;

    // 1. Authentic N-wave Double Boom (bow shock @ 0ms + tail shock @ 62ms)
    const crackOffsets = [0, 0.062];
    crackOffsets.forEach((off, idx) => {
      const t0 = now + off;
      const gainScale = idx === 0 ? 1.0 : 0.78;

      // Sharp pressurized shock crack (broadband burst through resonant low-mid filter)
      if (this._noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this._noiseBuffer;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(idx === 0 ? 3800 : 2800, t0);
        lp.frequency.exponentialRampToValueAtTime(140, t0 + 0.55);
        lp.Q.value = 1.1;

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.75 * amp * gainScale, t0 + 0.006);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + (idx === 0 ? 0.65 : 0.85));

        src.connect(lp);
        lp.connect(g);
        g.connect(dest);
        src.start(t0);
        src.stop(t0 + 0.9);
      }

      // Chest-thumping sub-bass pressure thud (96 Hz -> 22 Hz)
      const sub = this.ctx.createOscillator();
      sub.type = idx === 0 ? 'sine' : 'triangle';
      sub.frequency.setValueAtTime(idx === 0 ? 96 : 74, t0);
      sub.frequency.exponentialRampToValueAtTime(22, t0 + 0.65);

      const subGain = this.ctx.createGain();
      subGain.gain.setValueAtTime(0.001, t0);
      subGain.gain.linearRampToValueAtTime(0.68 * amp * gainScale, t0 + 0.008);
      subGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.92);

      sub.connect(subGain);
      subGain.connect(dest);
      sub.start(t0);
      sub.stop(t0 + 0.95);
    });
  }

  /**
   * Positions the 3D sound source on the vehicle, positions the AudioListener at the active camera,
   * applies distance-dependent atmospheric air absorption, and computes exact radial Doppler shift.
   */
  updateSpatial(vehiclePos, vehicleVel, cameraFrame, dt = 1 / 60) {
    if (!this.initialized || !this.vehiclePanner || !vehiclePos || !cameraFrame) return;
    const now = this.ctx.currentTime;
    const camPos = cameraFrame.position;
    const fwd = cameraFrame.forward;
    const up = cameraFrame.up;

    // 1. Place sound source on the 3D vehicle
    if (this.vehiclePanner.positionX) {
      this.vehiclePanner.positionX.setValueAtTime(vehiclePos.x, now);
      this.vehiclePanner.positionY.setValueAtTime(vehiclePos.y + 0.65, now);
      this.vehiclePanner.positionZ.setValueAtTime(vehiclePos.z, now);
    } else if (typeof this.vehiclePanner.setPosition === 'function') {
      this.vehiclePanner.setPosition(vehiclePos.x, vehiclePos.y + 0.65, vehiclePos.z);
    }

    // 2. Place Web Audio Listener at the active camera with matching 3D orientation
    const listener = this.ctx.listener;
    if (listener.positionX) {
      listener.positionX.setValueAtTime(camPos.x, now);
      listener.positionY.setValueAtTime(camPos.y, now);
      listener.positionZ.setValueAtTime(camPos.z, now);
      listener.forwardX.setValueAtTime(fwd.x, now);
      listener.forwardY.setValueAtTime(fwd.y, now);
      listener.forwardZ.setValueAtTime(fwd.z, now);
      listener.upX.setValueAtTime(up.x, now);
      listener.upY.setValueAtTime(up.y, now);
      listener.upZ.setValueAtTime(up.z, now);
    } else if (typeof listener.setPosition === 'function') {
      listener.setPosition(camPos.x, camPos.y, camPos.z);
      listener.setOrientation?.(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }

    // 3. Distance-based atmospheric high-frequency air absorption
    const dist = Math.hypot(camPos.x - vehiclePos.x, camPos.y - vehiclePos.y, camPos.z - vehiclePos.z);
    this.sourceDistanceM = dist;
    const airCutoff = Math.max(1500, Math.min(18500, 18500 / (1 + Math.max(0, dist - 7) * 0.042)));
    this.airAbsorptionFilter.frequency.setTargetAtTime(airCutoff, now, 0.03);

    // 4. Radial Doppler pitch multiplier
    const rawDoppler = computeDopplerRatio(vehiclePos, vehicleVel, camPos, cameraFrame.velocity);
    if (cameraFrame.didCut) {
      this.dopplerRatio = rawDoppler;
      this.snapDopplerNext = true;
    } else {
      this.dopplerRatio += (rawDoppler - this.dopplerRatio) * Math.min(1, dt * 24);
    }
  }

  /**
   * Centers the vehicle source directly at the listener with neutral Doppler (used for Garage Rev Test).
   */
  resetSpatialToListener() {
    this.dopplerRatio = 1.0;
    this.snapDopplerNext = true;
    this.sourceDistanceM = 4.0;
    if (!this.initialized || !this.vehiclePanner) return;
    const now = this.ctx.currentTime;
    if (this.vehiclePanner.positionX) {
      this.vehiclePanner.positionX.setValueAtTime(0, now);
      this.vehiclePanner.positionY.setValueAtTime(0, now);
      this.vehiclePanner.positionZ.setValueAtTime(-4, now);
    }
    const listener = this.ctx.listener;
    if (listener.positionX) {
      listener.positionX.setValueAtTime(0, now);
      listener.positionY.setValueAtTime(0, now);
      listener.positionZ.setValueAtTime(0, now);
      listener.forwardX.setValueAtTime(0, now);
      listener.forwardY.setValueAtTime(0, now);
      listener.forwardZ.setValueAtTime(-1, now);
      listener.upX.setValueAtTime(0, now);
      listener.upY.setValueAtTime(1, now);
      listener.upZ.setValueAtTime(0, now);
    }
    if (this.airAbsorptionFilter) {
      this.airAbsorptionFilter.frequency.setTargetAtTime(18500, now, 0.02);
    }
    if (this.circuitReverbSendGain) {
      this.circuitReverbSendGain.gain.setTargetAtTime(0.06, now, 0.04);
    }
    if (this.wallReflectSendGain) {
      this.wallReflectSendGain.gain.setTargetAtTime(0.14, now, 0.04);
    }
  }

  /**
   * Real-time per-frame audio synthesis update driven by live VehiclePhysics telemetry.
   */
  update(telemetry, weather, dt) {
    if (!this.initialized || !this.active) return;
    const now = this.ctx.currentTime;
    const p = this.profile;

    const idleRpm = telemetry.idleRpm ?? 1000;
    const rpm = Math.max(10, telemetry.rpm || idleRpm);
    const revLimit = Math.max(60, telemetry.revLimit || 9000);
    const rpmBase = idleRpm * 0.9;
    const rpmFrac = Math.max(0, Math.min(1.05, (rpm - rpmBase) / Math.max(20, revLimit - rpmBase)));
    const throttle = Math.max(0, Math.min(1, telemetry.throttle || 0));
    const speedKmh = telemetry.speedKmh || 0;
    const gear = telemetry.gear ?? 1;
    const aspiration = telemetry.aspiration || this.aspiration || 'NA';
    const turboType = telemetry.turboType || this.turboType || 'mid';
    const maxBoostBar = aspiration === 'NA' ? 0 : (telemetry.maxBoostBar ?? this.maxBoostBar ?? 0);
    const boostBar = aspiration === 'NA' ? 0 : (telemetry.boostBar ?? 0);
    const aspirationMode = aspiration === 'TB' ? 1 : aspiration === 'SC' ? 2 : 0;
    const turboSize =
      turboType === 'low' ? 0 : turboType === 'ultra_high' ? 3 : turboType === 'high' ? 2 : 1;
    const chargerCount = Math.max(1, Math.min(4, Math.round(telemetry.chargerCount ?? 1)));
    const doppler = this.dopplerRatio || 1.0;

    if (this.workletReady && this.workletNode) {
      // Stream live vehicle telemetry, forced-induction boost state & Doppler ratio to the 48kHz physical AudioWorklet
      const gearboxWhineAmt = CATEGORY_GEARBOX_WHINE[this.categoryId] ?? 0.1;
      const fanSuctionAmt = this.categoryId === 'fancar' ? 1.0 : 0.0;
      this.workletNode.port.postMessage({
        type: 'telemetry',
        rpm,
        idleRpm,
        revLimit,
        throttle,
        speedKmh,
        gear,
        gearboxWhineAmt,
        fanSuctionAmt,
        aspirationMode,
        turboSize,
        chargerCount,
        boostBar,
        maxBoostBar,
        micPerspective: this.micPerspective,
        dopplerRatio: doppler,
        snapDoppler: this.snapDopplerNext,
      });
      this.snapDopplerNext = false;
    } else {
      // Fallback 4-oscillator synth path (with Doppler pitch shift!)
      const revHz = (rpm / 60) * doppler;
      const maxAudioHz = 13500;
      for (let i = 0; i < 4; i++) {
        const freq = Math.min(maxAudioHz, Math.max(24, revHz * p.orders[i]));
        this.oscs[i].frequency.setTargetAtTime(freq, now, 0.015);
        const harmonicBoost = i >= 2 ? 0.55 + 0.65 * throttle * (0.4 + 0.6 * rpmFrac) : 0.78 + 0.35 * throttle;
        this.oscGains[i].gain.setTargetAtTime(p.gains[i] * harmonicBoost, now, 0.025);
      }

      let brapMod = 1.0;
      if (p.rotaryBrap > 0 && rpm < 3400) {
        const idleFactor = 1 - Math.max(0, (rpm - 1100) / 2300);
        this.brapPhase += dt * (8.5 + (rpm / 1000) * 2.2) * doppler * Math.PI * 2;
        const pulse = 0.5 + 0.5 * Math.sin(this.brapPhase);
        brapMod = 1.0 - p.rotaryBrap * idleFactor * 0.42 * (1 - pulse);
      }

      let revCutMod = 1.0;
      if (rpm >= revLimit * 0.992 && throttle > 0.2) {
        this.revCutPhase += dt * 24 * doppler * Math.PI * 2;
        revCutMod = Math.sin(this.revCutPhase) > -0.15 ? 1.0 : 0.18;
      }

      const f1 = Math.min(7200, (p.formants[0].freqBase + p.formants[0].freqRpm * rpmFrac + throttle * 260) * doppler);
      const f2 = Math.min(11500, (p.formants[1].freqBase + p.formants[1].freqRpm * rpmFrac + throttle * 450) * doppler);
      this.formant1.frequency.setTargetAtTime(f1, now, 0.025);
      this.formant2.frequency.setTargetAtTime(f2, now, 0.025);
      this.formant1Gain.gain.setTargetAtTime(p.formants[0].gain * (0.45 + 0.75 * throttle), now, 0.03);
      this.formant2Gain.gain.setTargetAtTime(p.formants[1].gain * (0.35 + 0.90 * throttle * (0.5 + 0.5 * rpmFrac)), now, 0.03);

      const bodyCutoff = Math.min(4800, (320 + rpmFrac * 780 + throttle * 420) * doppler);
      this.bodyFilter.frequency.setTargetAtTime(bodyCutoff, now, 0.03);
      this.combFilter.frequency.setTargetAtTime(Math.min(6000, (280 + rpmFrac * 1400) * doppler), now, 0.03);
      this.combGain.gain.setTargetAtTime((0.03 + 0.14 * throttle) * (0.45 + 0.55 * rpmFrac), now, 0.03);

      const engineVol = (0.28 + 0.36 * rpmFrac + 0.38 * throttle) * brapMod * revCutMod;
      this.engineOutGain.gain.setTargetAtTime(engineVol, now, 0.02);

      if (this.prevThrottle > 0.65 && throttle < 0.12 && rpmFrac > 0.58) {
        this.triggerShiftSound(rpmFrac * 0.75, true);
      }
      this.prevThrottle = throttle;

      if (aspiration === 'TB') {
        const turboBase = turboSize === 0 ? 2400 : turboSize === 3 ? 1450 : turboSize === 2 ? 1700 : 2000;
        const turboFreq = Math.min(12500, (turboBase + rpmFrac * 3600 + Math.min(5, boostBar) * 1100) * doppler);
        const turboLevel = Math.min(0.14, (0.025 + Math.min(4, boostBar) * 0.036) * (1 + (chargerCount - 1) * 0.12) * (0.4 + 0.6 * throttle));
        this.turboOsc.frequency.setTargetAtTime(turboFreq, now, 0.04);
        this.turboGain.gain.setTargetAtTime(turboLevel, now, 0.05);
      } else if (aspiration === 'SC') {
        const scOrder = p.scOrderRatio ?? 14.5;
        const scGainMult = p.scWhineGain ?? 1.0;
        const scFreq = Math.min(9500, Math.max(160, (rpm / 60) * scOrder * doppler));
        const scLevel = Math.min(0.24, (0.02 + 0.072 * throttle) * scGainMult * Math.max(0.3, maxBoostBar / 1.0) * (1 + (chargerCount - 1) * 0.1));
        this.turboOsc.frequency.setTargetAtTime(scFreq, now, 0.015);
        this.turboGain.gain.setTargetAtTime(scLevel, now, 0.025);
      } else {
        this.turboGain.gain.setTargetAtTime(0.0001, now, 0.05);
      }
    }

    // ==================== DISTANCE-DRIVEN CIRCUIT ECHO & TRACKSIDE WALL REFLECTION ====================
    // Follows real physical Direct-to-Reverberant Ratio (D/R):
    //  - Very close camera (Hood/Bumper ~1-2m, Garage 4m, Chase ~6m): tight, intimate direct sound with subtle air
    //  - Mid-to-far camera (Replay Follow, TV Flyby 15m..150m+): sweeping circuit-wide reverb & hillside/stand echo!
    if (this.circuitReverbSendGain && this.wallReflectSendGain) {
      this.transientEchoBoost = Math.max(0, this.transientEchoBoost - dt * 1.45);

      const isGarage = this.cameraModeId === 'garage';
      const dist = Math.max(0.5, this.sourceDistanceM || 6.0);

      // Continuous distance curve: 0.0 at <=1.5m (hood/bumper) -> ~0.12 at 6.5m (chase) -> ~0.46 at 28m -> 1.0 at >=78m
      const distNorm = Math.min(1.0, Math.max(0, (dist - 1.5) / 76));
      const distReverb = Math.pow(distNorm, 0.82);
      // Gentle ultra-far atmospheric fade beyond 170m so cars across the map fade naturally
      const farFieldFade = 1 / (1 + Math.max(0, dist - 170) * 0.0055);

      // High-RPM acoustic SPL radiation: quiet idle stays intimate, screaming redline & shift bangs project further!
      const splRadiation = Math.pow(rpmFrac, 1.18) * (0.40 + 0.60 * throttle);
      const surf = telemetry.surfaceSample;
      const wallProx = surf
        ? Math.max(surf.wallProximityLeft || 0, surf.wallProximityRight || 0)
        : 0;
      const inPit = Boolean(surf?.inPitLane || surf?.inPitBox);
      const inMainStraight = Boolean(surf?.inMainStraightZone);
      const onBridge = Boolean(surf?.isBridge);

      let targetCircuitSend;
      let targetWallSend;
      let sendHpHz;
      let sendLpHz;

      if (isGarage) {
        // Close 4m pit-garage rev test: keep engine crisp & raw, just light pit-bay concrete presence
        targetCircuitSend = 0.045 + splRadiation * 0.055 + this.transientEchoBoost * 0.12;
        targetWallSend = 0.13 + splRadiation * 0.10;
        sendHpHz = 320;
        sendLpHz = 6200;
      } else {
        // Unified distance-governed Direct-to-Reverberant curve across ALL driving & replay cameras!
        const baseCloseAir = 0.025 + splRadiation * 0.045;
        const venueScale = inMainStraight ? 1.12 : 1.0;
        const distProjectedEcho =
          distReverb * (0.42 + splRadiation * 0.44) * venueScale;
        const shiftEchoContribution =
          this.transientEchoBoost * (0.14 + distReverb * 0.52);

        targetCircuitSend =
          (baseCloseAir + distProjectedEcho + shiftEchoContribution) * farFieldFade;

        // Concrete wall / pit-wall / grandstand slapback:
        // Subtle when in open track, crisp when hugging barriers or blasting down pit straight, fades smoothly at extreme range
        const nearWallWeight = Math.min(1.0, Math.max(0.32, (dist - 0.8) / 10));
        const farWallFade = 1 / (1 + Math.max(0, dist - 45) * 0.015);
        const wallEnvAmt =
          0.025 +
          wallProx * 0.28 +
          (inMainStraight ? 0.16 : 0) +
          (inPit ? 0.26 : 0) +
          (onBridge ? 0.12 : 0);
        targetWallSend =
          wallEnvAmt * (0.50 + 0.50 * splRadiation) * nearWallWeight * farWallFade;

        // Tone shifts naturally with distance: crisp tight air up close -> warmer, fuller distant hillside echo afar
        sendHpHz = 320 - distReverb * 105; // 320 Hz up close -> 215 Hz far away
        sendLpHz = Math.max(2500, (6200 + splRadiation * 1600) - distReverb * 3400);
      }

      this.circuitReverbSendGain.gain.setTargetAtTime(Math.min(0.95, Math.max(0.02, targetCircuitSend)), now, 0.045);
      this.wallReflectSendGain.gain.setTargetAtTime(Math.min(0.75, Math.max(0.02, targetWallSend)), now, 0.035);
      if (this.circuitSendHP) {
        this.circuitSendHP.frequency.setTargetAtTime(sendHpHz, now, 0.05);
      }
      if (this.circuitSendLP) {
        this.circuitSendLP.frequency.setTargetAtTime(sendLpHz, now, 0.05);
      }
    }

    // Dual-Band Tire Squeal (attached to vehicleBus + Doppler-shifted!)
    const slipUtil = telemetry.maxSlipUtil || 0;
    const isWet = (weather?.wetness || 0) > 0.35;
    const slipOver = Math.max(0, slipUtil - 0.82);
    const speedFactor = Math.min(1, speedKmh / 35);
    const tireLevel = Math.min(0.30, slipOver * 0.44 * speedFactor);
    const tireFreq = Math.min(9000, (isWet ? 2400 + Math.min(1200, speedKmh * 5) : 1080 + Math.min(500, slipOver * 420)) * doppler);
    this.tireFilter.frequency.setTargetAtTime(tireFreq, now, 0.04);
    this.tireFilter.Q.setTargetAtTime(isWet ? 1.4 : 6.4, now, 0.05);
    this.tireGain.gain.setTargetAtTime(Math.max(0.0001, tireLevel), now, 0.03);

    this.tireFilter2.frequency.setTargetAtTime(Math.min(11000, (isWet ? 4200 : tireFreq * 1.92) * (isWet ? doppler : 1)), now, 0.04);
    this.tireFilter2.Q.setTargetAtTime(isWet ? 1.2 : 5.2, now, 0.05);
    this.tireGain2.gain.setTargetAtTime(Math.max(0.0001, tireLevel * (isWet ? 0.55 : 0.42)), now, 0.03);

    // Aerodynamic Wind & Road Rush (attenuates gently when viewing from distant trackside TV camera)
    const distWindAtten = 1 / (1 + Math.max(0, this.sourceDistanceM - 10) * 0.08);
    const windFrac = Math.max(0, (speedKmh - 50) / 280);
    const windLevel = Math.min(0.24, Math.pow(windFrac, 1.55) * 0.22 * distWindAtten);
    this.windFilter.frequency.setTargetAtTime(260 + windFrac * 720, now, 0.05);
    this.windGain.gain.setTargetAtTime(Math.max(0.0001, windLevel), now, 0.05);
  }
}
