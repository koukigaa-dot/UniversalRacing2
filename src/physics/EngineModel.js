import {
  SUPERCHARGER_SPEC,
  computeEngineDynoCurve,
  computeEngineOutputAtRpm,
  computeHorsepowerPS,
  computeTargetBoostBar,
  getChargerCount,
  getEffectiveEngineSpec,
  getTransmissionById,
  getTurboById,
} from '../config/defaults.js';

/**
 * Engine & Transmission Physics Model
 * - Supports all 15 engine architectures with displacement-governed realistic VE torque curves
 * - Forced induction simulation: NA, Turbocharger (low/mid/high spool lag & boost), Supercharger (zero-lag belt boost)
 * - Transmission architectures:
 *     - SCT (Single-Clutch Transmission): authentic clutch disengagement & shift lag (220ms up / 180ms down), AT/MT selectable
 *     - DCT (Dual-Clutch Transmission): pre-selected twin-clutch 35ms seamless torque handover, AT/MT selectable
 *     - CVT (Continuously Variable Transmission): stepless pulley ratio holding peak-power RPM at WOT with zero shift lag
 * - Real-time PS calculation: PS = torque(kgf·m) * rpm / 716.2
 */
export class EngineModel {
  constructor(setup) {
    this.setup = setup;
    this.engineSpec = getEffectiveEngineSpec(setup);
    this.txSpec = getTransmissionById(setup.transmissionType);
    this.peakPowerRpm = computeEngineDynoCurve(setup, 90).peakPowerRpm;
    this.idleRpm = this.engineSpec.idleRpm ?? 1000;
    this.rpm = this.idleRpm;
    this.gear = 1; // -1 = R, 0 = N, 1..gearCount (CVT uses 1 = D)
    this.cvtRatio = 2.85;
    this.shiftTimer = 0;
    this.autoShiftCooldown = 0;
    this.revLimiterActive = false;
    this.revLimiterTimer = 0;
    this.currentTorqueKgfm = 0;
    this.currentPowerPS = 0;
    this.currentBoostBar = 0;
    this.clutchEngagement = 1.0;
  }

  applySetup(setup) {
    this.setup = setup;
    this.engineSpec = getEffectiveEngineSpec(setup);
    this.txSpec = getTransmissionById(setup.transmissionType);
    this.peakPowerRpm = computeEngineDynoCurve(setup, 90).peakPowerRpm;
    this.idleRpm = this.engineSpec.idleRpm ?? 1000;
    if (this.txSpec.id === 'CVT') {
      if (this.gear > 1) this.gear = 1;
    } else if (this.gear > setup.gearCount) {
      this.gear = setup.gearCount;
    }
    this.rpm = Math.max(this.idleRpm, Math.min(this.rpm, setup.revLimit));
    this.revLimiterActive = false;
    this.revLimiterTimer = 0;
    this.shiftTimer = 0;
    if (setup.aspiration === 'NA') {
      this.currentBoostBar = 0;
    } else {
      this.currentBoostBar = Math.min(this.currentBoostBar, setup.boostBar || 0);
    }
  }

  reset() {
    this.rpm = this.idleRpm;
    this.gear = 1;
    this.cvtRatio = this.txSpec.maxRatio || 3.45;
    this.shiftTimer = 0;
    this.autoShiftCooldown = 0;
    this.revLimiterActive = false;
    this.revLimiterTimer = 0;
    this.currentTorqueKgfm = 0;
    this.currentPowerPS = 0;
    this.currentBoostBar = 0;
    this.clutchEngagement = 1.0;
  }

  getGearRatio(gear = this.gear) {
    if (gear === 0) return 0;
    if (gear === -1) return -3.35;
    if (this.txSpec.id === 'CVT') return this.cvtRatio;
    const idx = Math.max(0, Math.min(gear - 1, this.setup.gearRatios.length - 1));
    return this.setup.gearRatios[idx] || 1.0;
  }

  shiftUp() {
    if (this.txSpec.id === 'CVT') {
      if (this.gear >= 1) return false;
      this.gear = this.gear === -1 ? 0 : 1;
      this.shiftTimer = 0;
      this.revLimiterActive = false;
      this.revLimiterTimer = 0;
      return true;
    }
    if (this.gear >= this.setup.gearCount) return false;
    this.gear = this.gear === -1 ? 0 : this.gear + 1;
    this.shiftTimer = this.txSpec.shiftCutDuration;
    this.autoShiftCooldown = this.txSpec.id === 'DCT' ? 0.22 : 0.38;
    this.revLimiterActive = false;
    this.revLimiterTimer = 0;
    return true;
  }

  shiftDown() {
    if (this.gear <= -1) return false;
    if (this.txSpec.id === 'CVT') {
      this.gear = this.gear - 1;
      this.shiftTimer = 0;
      this.revLimiterActive = false;
      this.revLimiterTimer = 0;
      return true;
    }
    this.gear = this.gear - 1;
    this.shiftTimer = this.txSpec.downshiftCutDuration;
    this.autoShiftCooldown = this.txSpec.id === 'DCT' ? 0.20 : 0.34;
    this.revLimiterActive = false;
    this.revLimiterTimer = 0;
    // Slight throttle blip feel on downshift
    if (this.gear >= 1) {
      const revSpan = Math.max(20, this.setup.revLimit - this.idleRpm);
      const blip = Math.min(this.txSpec.id === 'DCT' ? 750 : 600, revSpan * 0.10);
      this.rpm = Math.min(this.setup.revLimit * 0.96, this.rpm + blip);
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
    const revSpan = Math.max(20, revLimit - this.idleRpm);
    const ratioScale = this.engineSpec.gearRatioScale ?? 1.0;
    const isCvt = this.txSpec.id === 'CVT';

    // Transmission shifting / CVT stepless pulley ratio control
    if (isCvt) {
      if (this.gear === 0 && throttle > 0.1) {
        this.gear = 1;
      } else if (this.gear > 1) {
        this.gear = 1;
      }
      if (this.gear === 1) {
        // CVT continuously adjusts pulley ratio to hold optimal RPM:
        // WOT holds peak-power RPM; partial throttle glides smoothly at lower cruise RPM
        const minR = this.txSpec.minRatio || 0.58;
        const maxR = this.txSpec.maxRatio || 3.45;
        const optimalHighRpm = Math.min(revLimit * 0.94, Math.max(this.idleRpm + revSpan * 0.20, this.peakPowerRpm));
        const speedNorm = Math.min(1, Math.abs(vehicleSpeedMs) / 70);
        const cruiseRpm = this.idleRpm + revSpan * 0.10 + speedNorm * (optimalHighRpm - this.idleRpm) * 0.38;
        const targetRpm = cruiseRpm + (optimalHighRpm - cruiseRpm) * Math.pow(throttle, 0.78);
        const wheelRpm = Math.abs(drivenWheelOmega) * (60 / (2 * Math.PI));
        const desiredTotalRatio = targetRpm / Math.max(85, wheelRpm);
        const desiredPulley = Math.max(
          minR,
          Math.min(maxR, desiredTotalRatio / Math.max(0.002, this.setup.finalDrive * ratioScale))
        );
        this.cvtRatio += (desiredPulley - this.cvtRatio) * Math.min(1, dt * 6.5);
      }
    } else if (this.setup.shiftMode === 'AT' && this.autoShiftCooldown <= 0) {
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
    const totalRatio = gearRatio * this.setup.finalDrive * ratioScale;
    const isShifting = this.shiftTimer > 0;
    const effectiveThrottle = isShifting ? throttle * (this.txSpec.shiftThrottleRetain ?? 0) : throttle;

    // Soft/hard fuel-cut rev limiter bounce (always recovers once RPM drops below hysteresis band)
    const revHysteresis = Math.max(1.5, Math.min(120, revSpan * 0.02));
    const revOvershoot = Math.max(3, Math.min(220, revSpan * 0.03));
    if (this.rpm >= revLimit) {
      this.revLimiterActive = true;
      this.revLimiterTimer = 0.055;
    } else {
      if (this.revLimiterTimer > 0) {
        this.revLimiterTimer = Math.max(0, this.revLimiterTimer - dt);
      }
      if (this.revLimiterActive && this.revLimiterTimer <= 0 && this.rpm < revLimit - revHysteresis) {
        this.revLimiterActive = false;
      }
    }

    const rpmFrac = (this.rpm - this.idleRpm) / revSpan;

    // Real-time forced-induction boost spool simulation (NA / Turbo low-mid-high / Supercharger)
    const asp = this.setup.aspiration || 'NA';
    if (asp === 'NA') {
      this.currentBoostBar = 0;
    } else {
      const wotTargetBoost = computeTargetBoostBar(this.setup, this.rpm);
      const loadDemand = effectiveThrottle > 0.03 ? Math.pow(effectiveThrottle, 0.72) : 0;
      const targetBoost = this.revLimiterActive ? wotTargetBoost * 0.45 : wotTargetBoost * loadDemand;
      const count = getChargerCount(this.setup);
      const spoolResponseMult = 1 + (count - 1) * 0.20;
      let upRate = SUPERCHARGER_SPEC.spoolUpRate * spoolResponseMult;
      let downRate = SUPERCHARGER_SPEC.spoolDownRate;
      if (asp === 'TB') {
        const tb = getTurboById(this.setup.turboType);
        upRate = tb.spoolUpRate * spoolResponseMult;
        downRate = tb.spoolDownRate;
      }
      const rate = targetBoost >= this.currentBoostBar ? upRate : downRate;
      this.currentBoostBar += (targetBoost - this.currentBoostBar) * Math.min(1, dt * rate);
      if (this.currentBoostBar < 0.002 && targetBoost === 0) this.currentBoostBar = 0;
    }

    const curveOut = computeEngineOutputAtRpm(this.setup, this.rpm, this.currentBoostBar);
    const maxCurveTorqueKgfm = curveOut.torqueKgfm;

    // Engine braking friction torque when lifting off throttle (scales gently with displacement/base torque;
    // ultra-low-RPM marine monsters cap pumping drag so fuel-cut rev limiter never locks driven wheels backwards)
    const dragTorqueBase = this.idleRpm < 500 ? Math.min(this.setup.maxTorque, 4500) : this.setup.maxTorque;
    const engineDragKgfm = (0.045 + 0.095 * Math.max(0, rpmFrac)) * dragTorqueBase;

    let netTorqueKgfm = 0;
    if (this.revLimiterActive) {
      netTorqueKgfm = -engineDragKgfm * 0.7;
    } else {
      netTorqueKgfm = maxCurveTorqueKgfm * effectiveThrottle - engineDragKgfm * (1 - effectiveThrottle);
    }

    // Engine inertia (higher cylinder count / rotary revs quicker; RealEngines use authentic rotating inertia)
    let flywheelInertia = Number.isFinite(this.engineSpec.flywheelInertia)
      ? this.engineSpec.flywheelInertia
      : (this.engineSpec.family === 'rotary' ? 0.14 : 0.22);
    if (this.idleRpm < 500) {
      flywheelInertia = Math.max(0.22, (this.setup.maxTorque * 9.80665) / (Math.max(40, revSpan) * (Math.PI / 30) * 1.35));
    }

    if (this.gear === 0 || Math.abs(totalRatio) < 0.0005) {
      // Neutral: free revving
      const rpmAccel = (netTorqueKgfm * 9.80665) / flywheelInertia;
      this.rpm += (rpmAccel * 60) / (2 * Math.PI) * dt;
      if (this.rpm < this.idleRpm) {
        this.rpm += (this.idleRpm - this.rpm) * Math.min(1, dt * 15);
      }
      this.rpm = Math.min(revLimit + revOvershoot, Math.max(this.idleRpm * 0.7, this.rpm));
      this.currentTorqueKgfm = Math.max(0, netTorqueKgfm);
      this.currentPowerPS = Math.max(0, computeHorsepowerPS(this.currentTorqueKgfm, this.rpm));
      return {
        wheelTorqueNm: 0,
        engineBrakingNm: 0,
        rpm: this.rpm,
        gear: this.gear,
        powerPS: this.currentPowerPS,
        torqueKgfm: this.currentTorqueKgfm,
        boostBar: this.currentBoostBar,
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
        this.idleRpm + effectiveThrottle * (revSpan * 0.35)
      );
      this.rpm += (launchTargetRpm - this.rpm) * Math.min(1, dt * 12);
    } else {
      // SCT fully disengages clutch during shift (0.0 -> clear shift lag!); DCT maintains partial torque overlap (0.65 -> seamless!)
      this.clutchEngagement = isShifting ? (this.txSpec.shiftClutchMin ?? 0.0) : 1.0;
      const targetRpm = Math.max(this.idleRpm, wheelCoupledRpm);
      const syncRate = isShifting ? (this.txSpec.id === 'DCT' ? 32 : 11) : 24;
      this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * syncRate);
    }

    this.rpm = Math.max(this.idleRpm * 0.85, Math.min(revLimit + revOvershoot, this.rpm));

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
      boostBar: this.currentBoostBar,
      isShifting,
      cvtRatio: this.cvtRatio,
    };
  }
}
