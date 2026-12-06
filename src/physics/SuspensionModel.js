import { ENGINE_LAYOUTS, getCategoryById } from '../config/defaults.js';

/**
 * 4-Wheel Natural-Frequency (Hz) Suspension & Dynamic Weight Transfer Model
 * - Converts user frontFreqHz / rearFreqHz directly into spring rates k = m_corner * (2*pi*f)^2
 * - Automatically computes critical bump/rebound damping coefficients
 * - Computes dynamic heave, pitch, roll, 4-wheel suspension compression strokes, and vertical loads Fz
 * - Exposes ground height query hook (ready for Phase 4 3D elevation & Suzuka overpass)
 */
export class SuspensionModel {
  constructor(setup) {
    this.setup = setup;
    this.heave = 0; // vertical chassis displacement from static ride height (m, positive = up)
    this.heaveVel = 0;
    this.pitch = 0; // rad (positive = nose dives down on braking, negative = squat on accel)
    this.pitchVel = 0;
    this.roll = 0; // rad around +Z (negative = body leans Left (+X) in Right turn, positive = leans Right (-X) in Left turn)
    this.rollVel = 0;

    this.wheelCompressions = { FL: 0, FR: 0, RL: 0, RR: 0 }; // meters (+ = compressed upward)
    this.wheelLoads = { FL: 3000, FR: 3000, RL: 3000, RR: 3000 }; // Newtons

    this._recomputeParams();
  }

  applySetup(setup) {
    this.setup = setup;
    this._recomputeParams();
  }

  reset() {
    this.heave = 0;
    this.heaveVel = 0;
    this.pitch = 0;
    this.pitchVel = 0;
    this.roll = 0;
    this.rollVel = 0;
    this.wheelCompressions = { FL: 0, FR: 0, RL: 0, RR: 0 };
    this._recomputeParams();
    this.wheelLoads = {
      FL: this.staticFrontLoad,
      FR: this.staticFrontLoad,
      RL: this.staticRearLoad,
      RR: this.staticRearLoad,
    };
  }

  _recomputeParams() {
    const cat = getCategoryById(this.setup.categoryId);
    const layout = ENGINE_LAYOUTS.find((l) => l.id === this.setup.engineLayout) || ENGINE_LAYOUTS[0];

    this.mass = cat.baseMass;
    this.wheelbase = cat.wheelbase;
    this.trackWidth = cat.trackWidth;
    this.cgHeight = cat.cgHeight;
    this.frontWeightRatio = layout.frontWeightRatio;
    this.rearWeightRatio = 1 - layout.frontWeightRatio;

    const g = 9.80665;
    const mFrontCorner = (this.mass * this.frontWeightRatio) / 2;
    const mRearCorner = (this.mass * this.rearWeightRatio) / 2;

    this.staticFrontLoad = mFrontCorner * g;
    this.staticRearLoad = mRearCorner * g;

    // Spring stiffness k = m * (2 * pi * f)^2 from natural frequency (Hz)
    const omegaF = 2 * Math.PI * this.setup.frontFreqHz;
    const omegaR = 2 * Math.PI * this.setup.rearFreqHz;
    this.kFront = mFrontCorner * omegaF * omegaF;
    this.kRear = mRearCorner * omegaR * omegaR;

    // Critical damping c_crit = 2 * sqrt(k * m)
    this.cFront = 2 * Math.sqrt(this.kFront * mFrontCorner) * 0.68;
    this.cRear = 2 * Math.sqrt(this.kRear * mRearCorner) * 0.68;

    // Anti-roll contribution: front ARB tuned slightly stiffer relative to static weight ratio
    // for stable high-speed cornering while still directly responding to front/rear Hz tuning.
    this.kRollFront = this.kFront * 1.48 * (this.trackWidth * this.trackWidth * 0.5);
    this.kRollRear = this.kRear * 1.22 * (this.trackWidth * this.trackWidth * 0.5);
    this.kRollTotal = this.kRollFront + this.kRollRear;
    const freqRatioSq =
      (this.setup.frontFreqHz * this.setup.frontFreqHz) /
      Math.max(0.25, this.setup.rearFreqHz * this.setup.rearFreqHz);
    const baseFrontArbBias = this.frontWeightRatio + 0.055;
    const rawRollShare =
      (baseFrontArbBias * freqRatioSq) /
      (baseFrontArbBias * freqRatioSq + (1 - baseFrontArbBias));
    this.frontRollShare = Math.max(0.32, Math.min(0.72, rawRollShare));

    // Pitch stiffness from front/rear springs
    const a = this.wheelbase * this.rearWeightRatio; // CG to front axle
    const b = this.wheelbase * this.frontWeightRatio; // CG to rear axle
    this.kPitch = 2 * this.kFront * a * a + 2 * this.kRear * b * b;

    // Moments of inertia for pitch and roll
    this.iPitch = this.mass * (this.wheelbase * 0.34) ** 2;
    this.iRoll = this.mass * (this.trackWidth * 0.36) ** 2;
    this.maxTravel = cat.id === 'suv' ? 0.14 : (cat.id === 'formula' || cat.id === 'fancar') ? 0.052 : 0.095;
  }

  /**
   * Step suspension heave, pitch, roll & compute 4-wheel vertical contact loads.
   * @param {number} dt Fixed sub-step (s)
   * @param {number} lonAccelMs2 Longitudinal acceleration (+ = accelerating forward, - = braking)
   * @param {number} latAccelMs2 Lateral acceleration (+ = accelerating Left/+X, - = accelerating Right/-X)
   * @param {number} frontDownforceN Aerodynamic downforce on front axle (N)
   * @param {number} rearDownforceN Aerodynamic downforce on rear axle (N)
   * @param {object} wheelGroundDeltas Optional terrain height offsets per wheel relative to car plane {FL,FR,RL,RR}
   */
  update(dt, lonAccelMs2, latAccelMs2, frontDownforceN, rearDownforceN, wheelGroundDeltas = null) {
    // 1. Heave dynamics (primarily aero downforce compression + terrain average)
    const kHeaveTotal = 2 * (this.kFront + this.kRear);
    const cHeaveTotal = 2 * (this.cFront + this.cRear);
    const totalDownforceN = frontDownforceN + rearDownforceN;
    const heaveAccel = (-totalDownforceN - kHeaveTotal * this.heave - cHeaveTotal * this.heaveVel) / this.mass;
    this.heaveVel += heaveAccel * dt;
    this.heave += this.heaveVel * dt;
    this.heave = Math.max(-this.maxTravel * 0.85, Math.min(this.maxTravel * 0.85, this.heave));

    // 2. Pitch dynamics (braking -> lonAccel < 0 -> nose dives down -> pitch > 0)
    const a = this.wheelbase * this.rearWeightRatio;
    const b = this.wheelbase * this.frontWeightRatio;
    const aeroPitchTorque = frontDownforceN * a - rearDownforceN * b;
    const inertiaPitchTorque = -this.mass * lonAccelMs2 * this.cgHeight;
    const cPitch = 2 * Math.sqrt(this.kPitch * this.iPitch) * 0.72;
    const pitchAccel = (inertiaPitchTorque + aeroPitchTorque - this.kPitch * this.pitch - cPitch * this.pitchVel) / this.iPitch;
    this.pitchVel += pitchAccel * dt;
    this.pitch += this.pitchVel * dt;
    this.pitch = Math.max(-0.11, Math.min(0.11, this.pitch));

    // 3. Roll dynamics
    // In a Right turn: latAccelMs2 < 0 (toward -X). Centrifugal force pushes CG Left (+X), leaning top Left (+X) -> roll < 0!
    const rollTorque = this.mass * latAccelMs2 * this.cgHeight;
    const cRoll = 2 * Math.sqrt(this.kRollTotal * this.iRoll) * 0.72;
    const rollAccel = (rollTorque - this.kRollTotal * this.roll - cRoll * this.rollVel) / this.iRoll;
    this.rollVel += rollAccel * dt;
    this.roll += this.rollVel * dt;
    this.roll = Math.max(-0.14, Math.min(0.14, this.roll));

    // 4. Individual wheel suspension compressions (+ = compressed upward into wheel well)
    const halfTrack = this.trackWidth * 0.5;
    const gd = wheelGroundDeltas || { FL: 0, FR: 0, RL: 0, RR: 0 };

    // Left wheels (+X): negative roll compresses Left (+X) downward into ground -> positive compression
    // Front wheels (+Z): positive pitch (nose dive) compresses Front -> positive compression
    const rawComp = {
      FL: -this.heave + this.pitch * a - this.roll * halfTrack + gd.FL,
      FR: -this.heave + this.pitch * a + this.roll * halfTrack + gd.FR,
      RL: -this.heave - this.pitch * b - this.roll * halfTrack + gd.RL,
      RR: -this.heave - this.pitch * b + this.roll * halfTrack + gd.RR,
    };

    for (const k of ['FL', 'FR', 'RL', 'RR']) {
      this.wheelCompressions[k] = Math.max(-this.maxTravel, Math.min(this.maxTravel, rawComp[k]));
    }

    // 5. Dynamic 4-wheel vertical contact loads Fz (Static + Aero + Longitudinal + Lateral Roll-Stiffness Transfer)
    const lonTransferTotal = (this.mass * lonAccelMs2 * this.cgHeight) / this.wheelbase; // + on accel -> shifts weight to Rear
    const frontAxleLoad = Math.max(0, this.staticFrontLoad * 2 + frontDownforceN - lonTransferTotal);
    const rearAxleLoad = Math.max(0, this.staticRearLoad * 2 + rearDownforceN + lonTransferTotal);

    // Lateral transfer: in Right turn (latAccelMs2 < 0), weight shifts to Left (+X) outer wheels!
    const totalLatTransfer = (-this.mass * latAccelMs2 * this.cgHeight) / this.trackWidth;
    const frontLatTransfer = totalLatTransfer * this.frontRollShare;
    const rearLatTransfer = totalLatTransfer * (1 - this.frontRollShare);

    // Add direct spring delta from terrain bumps/curbs
    const flBump = gd.FL * this.kFront;
    const frBump = gd.FR * this.kFront;
    const rlBump = gd.RL * this.kRear;
    const rrBump = gd.RR * this.kRear;

    this.wheelLoads.FL = Math.max(0, frontAxleLoad * 0.5 + frontLatTransfer + flBump);
    this.wheelLoads.FR = Math.max(0, frontAxleLoad * 0.5 - frontLatTransfer + frBump);
    this.wheelLoads.RL = Math.max(0, rearAxleLoad * 0.5 + rearLatTransfer + rlBump);
    this.wheelLoads.RR = Math.max(0, rearAxleLoad * 0.5 - rearLatTransfer + rrBump);

    return {
      heave: this.heave,
      pitch: this.pitch,
      roll: this.roll,
      compressions: this.wheelCompressions,
      loads: this.wheelLoads,
    };
  }
}
