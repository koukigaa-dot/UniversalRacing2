import { computeHorsepowerPS, getEngineById } from '../config/defaults.js';

/**
 * Engine & Transmission Physics Model
 * - Supports all 14 engine architectures with family-specific torque curves
 * - 4-8 speed manual (MT) or automatic (AT) gearbox with custom gear & final ratios
 * - Real-time PS calculation: PS = torque(kgf·m) * rpm / 716.2
 */
export class EngineModel {
  constructor(setup) {
    this.setup = setup;
    this.engineSpec = getEngineById(setup.engineTypeId);
    this.idleRpm = 1000;
    this.rpm = this.idleRpm;
    this.gear = 1; // -1 = R, 0 = N, 1..gearCount
    this.shiftTimer = 0;
    this.shiftCutDuration = 0.08;
    this.autoShiftCooldown = 0;
    this.revLimiterActive = false;
    this.revLimiterTimer = 0;
    this.currentTorqueKgfm = 0;
    this.currentPowerPS = 0;
    this.clutchEngagement = 1.0;
  }

  applySetup(setup) {
    this.setup = setup;
    this.engineSpec = getEngineById(setup.engineTypeId);
    if (this.gear > setup.gearCount) {
      this.gear = setup.gearCount;
    }
    this.rpm = Math.min(this.rpm, setup.revLimit);
    this.revLimiterActive = false;
    this.revLimiterTimer = 0;
  }

  reset() {
    this.rpm = this.idleRpm;
    this.gear = 1;
    this.shiftTimer = 0;
    this.autoShiftCooldown = 0;
    this.revLimiterActive = false;
    this.revLimiterTimer = 0;
    this.currentTorqueKgfm = 0;
    this.currentPowerPS = 0;
    this.clutchEngagement = 1.0;
  }

  getGearRatio(gear = this.gear) {
    if (gear === 0) return 0;
    if (gear === -1) return -3.35;
    const idx = Math.max(0, Math.min(gear - 1, this.setup.gearRatios.length - 1));
    return this.setup.gearRatios[idx] || 1.0;
  }

  shiftUp() {
    if (this.gear >= this.setup.gearCount) return false;
    this.gear = this.gear === -1 ? 0 : this.gear + 1;
    this.shiftTimer = this.shiftCutDuration;
    this.autoShiftCooldown = 0.32;
    this.revLimiterActive = false;
    this.revLimiterTimer = 0;
    return true;
  }

  shiftDown() {
    if (this.gear <= -1) return false;
    this.gear = this.gear - 1;
    this.shiftTimer = this.shiftCutDuration * 0.75;
    this.autoShiftCooldown = 0.28;
    this.revLimiterActive = false;
    this.revLimiterTimer = 0;
    // Slight throttle blip feel on downshift
    if (this.gear >= 1) {
      this.rpm = Math.min(this.setup.revLimit * 0.96, this.rpm + 650);
    }
    return true;
  }

  /**
   * Normalized torque curve [0..1] based on engine architecture family & rpm fraction.
   */
  _getNormalizedTorqueCurve(rpmFrac) {
    const f = Math.max(0, Math.min(1.05, rpmFrac));
    const family = this.engineSpec.family;

    if (family === 'rotary') {
      // Rotary: lighter low-end, ferocious top-end pull
      const low = 0.48 + 0.52 * Math.sin(Math.pow(f, 0.85) * Math.PI * 0.72);
      const topBoost = f > 0.62 ? (f - 0.62) * 0.34 : 0;
      const drop = f > 0.96 ? (f - 0.96) * 4.0 : 0;
      return Math.max(0.25, Math.min(1.0, low + topBoost - drop));
    }

    if (family === 'w') {
      // W-type: huge broad torque plateau from low to high RPM
      const rise = 1 - Math.exp(-f * 5.2);
      const fall = f > 0.86 ? (f - 0.86) * 1.45 : 0;
      return Math.max(0.45, Math.min(1.0, 0.52 + 0.50 * rise - fall));
    }

    if (family === 'v') {
      // V-type: strong mid-to-high powerband (especially high-rev V10/V12)
      const peakPos = this.engineSpec.cylinders >= 10 ? 0.78 : 0.68;
      const dist = (f - peakPos) / 0.62;
      const bell = Math.exp(-dist * dist * 1.15);
      const base = 0.52 + 0.48 * bell;
      const tail = f > 0.94 ? (f - 0.94) * 3.2 : 0;
      return Math.max(0.32, Math.min(1.0, base - tail));
    }

    // Inline & Flat: smooth classic balanced curve peaking around 65-72% rev range
    const dist = (f - 0.66) / 0.58;
    const bell = Math.exp(-dist * dist * 1.1);
    const tail = f > 0.92 ? (f - 0.92) * 3.0 : 0;
    return Math.max(0.35, Math.min(1.0, 0.50 + 0.50 * bell - tail));
  }

  /**
   * Step engine & transmission dynamics.
   * @param {number} dt Fixed physics sub-step (seconds)
   * @param {number} throttle 0..1
   * @param {number} brake 0..1
   * @param {number} drivenWheelOmega Average angular velocity of driven wheels (rad/s)
   * @param {number} vehicleSpeedMs Signed forward vehicle speed (m/s)
   * @returns {{ wheelTorqueNm: number, engineBrakingNm: number, rpm: number, gear: number, powerPS: number, torqueKgfm: number }}
   */
  update(dt, throttle, brake, drivenWheelOmega, vehicleSpeedMs) {
    if (this.shiftTimer > 0) this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    if (this.autoShiftCooldown > 0) this.autoShiftCooldown = Math.max(0, this.autoShiftCooldown - dt);

    const revLimit = this.setup.revLimit;

    // Automatic transmission (AT) logic for forward gears 1..N
    if (this.setup.shiftMode === 'AT' && this.autoShiftCooldown <= 0) {
      if (this.gear === 0 && throttle > 0.1) {
        this.gear = 1;
      } else if (this.gear >= 1) {
        const upThreshold = revLimit * (throttle > 0.7 ? 0.935 : 0.72);
        const downThreshold = revLimit * (throttle > 0.7 ? 0.52 : 0.36);

        if (this.gear < this.setup.gearCount && this.rpm >= upThreshold && throttle > 0.15) {
          this.shiftUp();
        } else if (this.gear > 1 && this.rpm <= downThreshold && Math.abs(vehicleSpeedMs) > 3.0) {
          // Check that downshifting won't over-rev past 92% of rev limit
          const curRatio = this.getGearRatio(this.gear);
          const lowerRatio = this.getGearRatio(this.gear - 1);
          const projectedRpm = this.rpm * (lowerRatio / curRatio);
          if (projectedRpm < revLimit * 0.91) {
            this.shiftDown();
          }
        }
      }
    }

    const gearRatio = this.getGearRatio(this.gear);
    const totalRatio = gearRatio * this.setup.finalDrive;
    const isShifting = this.shiftTimer > 0;
    const effectiveThrottle = isShifting ? 0 : throttle;

    // Soft/hard fuel-cut rev limiter bounce (always recovers once RPM drops below hysteresis band)
    if (this.rpm >= revLimit) {
      this.revLimiterActive = true;
      this.revLimiterTimer = 0.055;
    } else {
      if (this.revLimiterTimer > 0) {
        this.revLimiterTimer = Math.max(0, this.revLimiterTimer - dt);
      }
      if (this.revLimiterActive && this.revLimiterTimer <= 0 && this.rpm < revLimit - 120) {
        this.revLimiterActive = false;
      }
    }

    const rpmFrac = (this.rpm - this.idleRpm) / Math.max(1000, revLimit - this.idleRpm);
    const maxCurveTorqueKgfm = this.setup.maxTorque * this._getNormalizedTorqueCurve(rpmFrac);

    // Engine braking friction torque when lifting off throttle (moderated for stable high-speed lift-off)
    const engineDragKgfm = (0.045 + 0.095 * Math.max(0, rpmFrac)) * this.setup.maxTorque;

    let netTorqueKgfm = 0;
    if (this.revLimiterActive) {
      netTorqueKgfm = -engineDragKgfm * 0.7;
    } else {
      netTorqueKgfm = maxCurveTorqueKgfm * effectiveThrottle - engineDragKgfm * (1 - effectiveThrottle);
    }

    // Engine inertia (higher cylinder count / rotary revs slightly quicker)
    const flywheelInertia = this.engineSpec.family === 'rotary' ? 0.14 : 0.22;

    if (this.gear === 0 || Math.abs(totalRatio) < 0.01) {
      // Neutral: free revving
      const rpmAccel = (netTorqueKgfm * 9.80665) / flywheelInertia;
      this.rpm += (rpmAccel * 60) / (2 * Math.PI) * dt;
      if (this.rpm < this.idleRpm) {
        this.rpm += (this.idleRpm - this.rpm) * Math.min(1, dt * 15);
      }
      this.rpm = Math.min(revLimit + 180, Math.max(700, this.rpm));
      this.currentTorqueKgfm = Math.max(0, netTorqueKgfm);
      this.currentPowerPS = Math.max(0, computeHorsepowerPS(this.currentTorqueKgfm, this.rpm));
      return {
        wheelTorqueNm: 0,
        engineBrakingNm: 0,
        rpm: this.rpm,
        gear: this.gear,
        powerPS: this.currentPowerPS,
        torqueKgfm: this.currentTorqueKgfm,
      };
    }

    // Drivetrain coupling & automatic launch clutch slip at low RPM/speed
    const wheelCoupledRpm = Math.abs(drivenWheelOmega * totalRatio) * (60 / (2 * Math.PI));
    const launchSpeed = Math.abs(vehicleSpeedMs);

    if (launchSpeed < 3.5 && effectiveThrottle > 0.05) {
      // Smooth launch clutch slip so car launches crisply instead of stalling
      this.clutchEngagement = Math.min(1, 0.35 + (launchSpeed / 3.5) * 0.65);
      const launchTargetRpm = Math.max(
        wheelCoupledRpm,
        this.idleRpm + effectiveThrottle * (revLimit * 0.32)
      );
      this.rpm += (launchTargetRpm - this.rpm) * Math.min(1, dt * 12);
    } else {
      this.clutchEngagement = isShifting ? 0.15 : 1.0;
      const targetRpm = Math.max(this.idleRpm, wheelCoupledRpm);
      // Slight elastic driveline compliance
      this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 24);
    }

    this.rpm = Math.max(this.idleRpm * 0.85, Math.min(revLimit + 220, this.rpm));

    const drivetrainEfficiency = 0.88;
    const outputTorqueKgfm = Math.max(0, netTorqueKgfm);
    const engineBrakeTorqueKgfm = Math.max(0, -netTorqueKgfm);

    this.currentTorqueKgfm = outputTorqueKgfm;
    this.currentPowerPS = Math.max(0, computeHorsepowerPS(outputTorqueKgfm, this.rpm));

    const wheelTorqueNm =
      outputTorqueKgfm * 9.80665 * totalRatio * drivetrainEfficiency * this.clutchEngagement;
    const engineBrakingNm =
      engineBrakeTorqueKgfm * 9.80665 * Math.abs(totalRatio) * drivetrainEfficiency * this.clutchEngagement;

    return {
      wheelTorqueNm,
      engineBrakingNm,
      rpm: this.rpm,
      gear: this.gear,
      powerPS: this.currentPowerPS,
      torqueKgfm: this.currentTorqueKgfm,
    };
  }
}
