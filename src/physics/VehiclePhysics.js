import {
  DRIVETRAINS,
  ENGINE_LAYOUTS,
  getCategoryById,
  getEngineById,
  getWeatherById,
} from '../config/defaults.js';
import { EngineModel } from './EngineModel.js';
import { SuspensionModel } from './SuspensionModel.js';
import { TireModel } from './TireModel.js';

const DEG2RAD = Math.PI / 180;
const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

const FIXED_DT = 1 / 120; // 120 Hz fixed physics sub-step for crisp tire & suspension stability
const WHEEL_KEYS = ['FL', 'FR', 'RL', 'RR'];

/**
 * Full 4-Wheel Realistic Vehicle Physics Integrator
 * - Fixed 120Hz sub-stepping
 * - Combined-slip friction circle tires with temp, wear, wetness & camber/toe
 * - Natural-frequency (Hz) suspension, dynamic heave/pitch/roll & 4-wheel weight transfer
 * - v^2 Aerodynamic downforce (front/rear split) & induced drag
 * - FF / RWD / 4WD torque distribution + Limited Slip Differential (LSD)
 * - 14 Engine architectures, dynamic F/M/R weight & yaw inertia, 4-8 speed AT/MT
 * - Pluggable surface sampler hook for Phase 4 3D tracks & Suzuka overpass collision
 */
export class VehiclePhysics {
  constructor(initialSetup) {
    this.setup = initialSetup;
    this.weather = getWeatherById('sunny');
    this.surfaceSampler = null; // Phase 4 circuit hook: (x, z, prevY, trackHint) => { y, normal, surfaceType, trackHint }

    this.engine = new EngineModel(initialSetup);
    this.tires = new TireModel(initialSetup.tireId);
    this.suspension = new SuspensionModel(initialSetup);

    this.accumulator = 0;
    this.wheelRadius = 0.34;
    this.wheelInertia = 1.25;

    this.reset();
  }

  setSurfaceSampler(samplerFn) {
    this.surfaceSampler = samplerFn;
  }

  applySetup(setup) {
    this.setup = setup;
    this.engine.applySetup(setup);
    this.tires.applyTireId(setup.tireId);
    this.suspension.applySetup(setup);
    this._recomputeBodySpecs();
  }

  applyWeather(weather) {
    this.weather = weather;
  }

  _recomputeBodySpecs() {
    const cat = getCategoryById(this.setup.categoryId);
    const layout = ENGINE_LAYOUTS.find((l) => l.id === this.setup.engineLayout) || ENGINE_LAYOUTS[0];
    this.cat = cat;
    this.mass = cat.baseMass;
    this.wheelbase = cat.wheelbase;
    this.trackWidth = cat.trackWidth;

    // CG offset along Z based on engine layout (front / middle / rear)
    const a = this.wheelbase * (1 - layout.frontWeightRatio); // distance from CG to front axle
    const b = this.wheelbase * layout.frontWeightRatio; // distance from CG to rear axle
    const halfT = this.trackWidth * 0.5;

    // Three.js car frame: +X = Left, -X = Right, +Z = Forward
    this.wheelOffsets = {
      FL: { x: +halfT, z: +a, isFront: true, side: +1 },
      FR: { x: -halfT, z: +a, isFront: true, side: -1 },
      RL: { x: +halfT, z: -b, isFront: false, side: +1 },
      RR: { x: -halfT, z: -b, isFront: false, side: -1 },
    };

    // Yaw moment of inertia: Mid-engine has tightest polar inertia; front/rear slightly higher
    const inertiaFactor =
      layout.id === 'middle' ? 0.24 : layout.id === 'front' ? 0.285 : 0.295;
    this.yawInertia = this.mass * (this.wheelbase * this.wheelbase + this.trackWidth * this.trackWidth) * inertiaFactor;

    // Preserve current fuel percentage when switching vehicle categories mid-session
    const prevCap = this.fuelCapacityL || cat.fuelCapacityL || 65;
    const prevFuelRatio =
      Number.isFinite(this.fuelL) && Number.isFinite(prevCap) && prevCap > 0
        ? clamp(this.fuelL / prevCap, 0, 1)
        : 1.0;
    this.fuelCapacityL = cat.fuelCapacityL || 65;
    this.fuelL = this.fuelCapacityL * prevFuelRatio;
  }

  refuel() {
    this.fuelL = this.fuelCapacityL;
  }

  reset(spawnPos = { x: 0, y: 0, z: 0 }, spawnHeading = 0, spawnTrackHint = null) {
    this._recomputeBodySpecs();
    this.engine.reset();
    this.tires.reset();
    this.suspension.reset();

    this.position = { x: spawnPos.x, y: spawnPos.y, z: spawnPos.z };
    this.heading = spawnHeading;
    this.vxWorld = 0;
    this.vzWorld = 0;
    this.yawRate = 0;

    this.localVx = 0; // +X Left
    this.localVz = 0; // +Z Forward
    this.lonAccel = 0;
    this.latAccel = 0;
    this.steerAngle = 0;

    this.wheelOmega = { FL: 0, FR: 0, RL: 0, RR: 0 };
    this.wheelSpinAngle = { FL: 0, FR: 0, RL: 0, RR: 0 };
    this.frontDownforceN = 0;
    this.rearDownforceN = 0;
    this.trackHint = spawnTrackHint;
    this.groundPitch = 0;
    this.groundRoll = 0;
    this.lastSurfaceSample = null;
    this.currentSurfaceMuScale = 1.0;
    this.currentExtraDrag = 0;
    this.currentSlopeAccelLon = 0;

    this.lapTime = 0;
    this.bestLap = null;
    this.lapCount = 1;
    this.accumulator = 0;

    this.fuelL = this.fuelCapacityL;
    this.fuelRateLps = 0;
    this.tcsIntervention = 0;
    this.tcsActive = false;
  }

  shiftUp() {
    return this.engine.shiftUp();
  }

  shiftDown() {
    return this.engine.shiftDown();
  }

  /**
   * Advance vehicle simulation using fixed 120Hz sub-steps.
   */
  update(frameDt, input) {
    const clampedDt = Math.min(0.05, Math.max(0.0005, frameDt));
    this.lapTime += clampedDt;
    this.accumulator += clampedDt;

    while (this.accumulator >= FIXED_DT) {
      this._step(FIXED_DT, input);
      this.accumulator -= FIXED_DT;
    }

    return this.getTelemetry(input);
  }

  _step(dt, input) {
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);

    // Transform world velocity into car local frame:
    // Forward (+Z): (sinH, cosH), Left (+X): (cosH, -sinH)
    this.localVz = this.vxWorld * sinH + this.vzWorld * cosH;
    this.localVx = this.vxWorld * cosH - this.vzWorld * sinH;
    const speedMag = Math.hypot(this.localVz, this.localVx);

    // 1. Speed-sensitive steering envelope + oversteer-aware caster self-aligning assistance
    // Full lock (~32 deg) for tight hairpins, refined precision at 180-350+ km/h without starving cornering G
    const maxSteerLow = 0.56;
    const speedSteerLimit = Math.max(
      0.046,
      maxSteerLow / (1 + speedMag * 0.016 + speedMag * speedMag * 0.00165)
    );
    const beta = this.localVz > 6 ? Math.atan2(this.localVx, this.localVz) : 0;
    const highSpeedFactor = clamp((this.localVz - 16) / 36, 0, 1);
    const handbrakeAssistMask = 1 - clamp(input.handbrake, 0, 1) * 0.85;

    // Natural pneumatic/caster self-aligning torque: stays neutral during normal gripping cornering,
    // and smoothly counter-steers when rear slip grows past normal cornering angle or diverges into oversteer.
    const absBeta = Math.abs(beta);
    const isOversteering = this.yawRate * beta < 0;
    const alignThreshold = isOversteering ? 0.045 : 0.088;
    const excessBeta = Math.max(0, absBeta - alignThreshold);
    const alignGain = isOversteering
      ? 0.45 + 0.42 * highSpeedFactor
      : 0.28 + 0.30 * highSpeedFactor;
    const selfAlignSteer =
      Math.sign(beta) *
      Math.min(0.28, excessBeta * alignGain) *
      handbrakeAssistMask;

    const rawTargetSteer = -input.steer * speedSteerLimit + selfAlignSteer;
    const targetSteerAngle = clamp(rawTargetSteer, -maxSteerLow, maxSteerLow);

    // Smooth turn-in at high speed to prevent abrupt keyboard yaw spikes, while keeping return/counter-steer crisp
    const turningFurtherOut =
      Math.abs(targetSteerAngle) > Math.abs(this.steerAngle) &&
      targetSteerAngle * this.steerAngle >= 0;
    const steerResponseRate = turningFurtherOut
      ? 16.5 - 7.5 * highSpeedFactor
      : 18.0;
    this.steerAngle += (targetSteerAngle - this.steerAngle) * Math.min(1, dt * steerResponseRate);

    // 2. Aerodynamics (Downforce & Drag proportional to v^2, calibrated to realistic L/D ratios)
    // Sports ~260kg @250km/h, GT3 ~700kg @250km/h, Prototype ~1800kg @300km/h, Formula ~2700kg @300km/h
    const vForwardPos = Math.max(0, this.localVz);
    const vSq = vForwardPos * vForwardPos;
    this.frontDownforceN = (this.setup.downforceFront + this.cat.baseDownforce * 16) * 0.0022 * vSq;
    this.rearDownforceN = (this.setup.downforceRear + this.cat.baseDownforce * 24) * 0.0029 * vSq;

    const totalDfSetting = this.setup.downforceFront + this.setup.downforceRear;
    const airDensityHalf = 0.6125; // 0.5 * 1.225 kg/m^3
    const aeroDragArea = this.cat.baseDragArea + totalDfSetting * 0.00026;
    const dragForceN = airDensityHalf * aeroDragArea * speedMag * speedMag;

    // 3. Suspension & 4-wheel vertical loads Fz
    const susp = this.suspension.update(
      dt,
      this.lonAccel,
      this.latAccel,
      this.frontDownforceN,
      this.rearDownforceN
    );

    // 4. Engine & Drivetrain torque calculation
    const drivetrainSpec = DRIVETRAINS.find((d) => d.id === this.setup.drivetrain) || DRIVETRAINS[1];
    const fDriveShare = drivetrainSpec.frontDriveRatio;
    const rDriveShare = 1 - fDriveShare;

    const frontAvgOmega = (this.wheelOmega.FL + this.wheelOmega.FR) * 0.5;
    const rearAvgOmega = (this.wheelOmega.RL + this.wheelOmega.RR) * 0.5;
    const drivenOmega = frontAvgOmega * fDriveShare + rearAvgOmega * rDriveShare;

    // 4a. Traction Control System (TCS levels 0..5): monitors driven wheelspin & power-on cornering slip
    const tcsLevel = clamp(Math.round(this.setup.tcsLevel ?? 0), 0, 5);
    let targetTcsCut = 0;
    if (tcsLevel > 0 && input.throttle > 0.05 && input.handbrake < 0.2 && this.localVz > -0.5) {
      let maxDrivenSlip = 0;
      let maxDrivenUtil = 0;
      if (fDriveShare > 0) {
        maxDrivenSlip = Math.max(maxDrivenSlip, this.tires.state.FL.slipRatio, this.tires.state.FR.slipRatio);
        maxDrivenUtil = Math.max(maxDrivenUtil, this.tires.state.FL.gripUtilization, this.tires.state.FR.gripUtilization);
      }
      if (rDriveShare > 0) {
        maxDrivenSlip = Math.max(maxDrivenSlip, this.tires.state.RL.slipRatio, this.tires.state.RR.slipRatio);
        maxDrivenUtil = Math.max(maxDrivenUtil, this.tires.state.RL.gripUtilization, this.tires.state.RR.gripUtilization);
      }

      const slipThresholds = [0, 0.13, 0.10, 0.075, 0.055, 0.038];
      const betaThresholds = [0, 0.15, 0.115, 0.090, 0.070, 0.052];
      const tcsGains = [0, 4.8, 6.2, 8.0, 10.5, 13.5];
      const tcsMaxCuts = [0, 0.72, 0.80, 0.86, 0.90, 0.92];

      const excessSlip = Math.max(0, maxDrivenSlip - slipThresholds[tcsLevel]);
      const excessCornerSlip =
        rDriveShare > 0 && this.localVz > 8
          ? Math.max(0, absBeta - betaThresholds[tcsLevel]) * (0.65 + 0.35 * highSpeedFactor)
          : 0;
      const utilExcess =
        absBeta > 0.035 && maxDrivenSlip > 0.02
          ? Math.max(0, maxDrivenUtil - (1.12 - tcsLevel * 0.03)) * 0.18
          : 0;

      targetTcsCut = clamp(
        (excessSlip + excessCornerSlip * 1.15 + utilExcess) * tcsGains[tcsLevel],
        0,
        tcsMaxCuts[tcsLevel]
      );
    }

    if (tcsLevel === 0) {
      this.tcsIntervention = 0;
      this.tcsActive = false;
    } else {
      const tcsRate = targetTcsCut > this.tcsIntervention ? 55.0 : 12.0;
      this.tcsIntervention += (targetTcsCut - this.tcsIntervention) * Math.min(1, dt * tcsRate);
      if (this.tcsIntervention < 0.004 && targetTcsCut === 0) this.tcsIntervention = 0;
      this.tcsActive = this.tcsIntervention > 0.04;
    }

    // 4b. Fuel-gated & TCS-modulated throttle to EngineModel
    const hasFuel = this.fuelL > 0.0001;
    const engineThrottle = hasFuel ? input.throttle * (1 - this.tcsIntervention) : 0;

    const engOut = this.engine.update(dt, engineThrottle, input.brake, drivenOmega, this.localVz);

    // 4c. Fuel consumption proportional to power output & throttle demand
    if (hasFuel) {
      const burnRateLps =
        (0.0006 + Math.pow(Math.max(0, engOut.powerPS), 0.90) * 0.00032) *
        (0.22 + 0.78 * engineThrottle);
      this.fuelRateLps = burnRateLps;
      this.fuelL = Math.max(0, this.fuelL - burnRateLps * dt);
    } else {
      this.fuelRateLps = 0;
    }

    // Distribute drive torque with 1.5-way LSD bias (stabilizes both power-on exit and lift-off decel)
    const wheelDriveTorque = { FL: 0, FR: 0, RL: 0, RR: 0 };
    const totalDriveNm = engOut.wheelTorqueNm;
    const totalEngBrakeNm = engOut.engineBrakingNm;
    const lsdAccelLock = 0.38;
    const lsdDecelLock = 0.28;

    if (fDriveShare > 0) {
      const fTotal = totalDriveNm * fDriveShare;
      const fDecel = totalEngBrakeNm * fDriveShare;
      const diffOmega = this.wheelOmega.FL - this.wheelOmega.FR;
      const lsdBase = Math.abs(fTotal) * lsdAccelLock + fDecel * lsdDecelLock;
      const lsdTransfer = Math.max(-0.28, Math.min(0.28, -diffOmega * 0.045)) * lsdBase;
      wheelDriveTorque.FL = fTotal * 0.5 + lsdTransfer;
      wheelDriveTorque.FR = fTotal * 0.5 - lsdTransfer;
    }
    if (rDriveShare > 0) {
      const rTotal = totalDriveNm * rDriveShare;
      const rDecel = totalEngBrakeNm * rDriveShare;
      const diffOmega = this.wheelOmega.RL - this.wheelOmega.RR;
      const lsdBase = Math.abs(rTotal) * lsdAccelLock + rDecel * lsdDecelLock;
      const lsdTransfer = Math.max(-0.28, Math.min(0.28, -diffOmega * 0.045)) * lsdBase;
      wheelDriveTorque.RL = rTotal * 0.5 + lsdTransfer;
      wheelDriveTorque.RR = rTotal * 0.5 - lsdTransfer;
    }

    // 5. Braking & Handbrake torques (load-proportional EBD + front safety margin + rear handbrake lock)
    const maxBrakeTorqueTotal = this.mass * 4.4; // generous realistic deceleration (~1.1-1.5G on slicks)
    const frontLoadSum = susp.loads.FL + susp.loads.FR;
    const rearLoadSum = susp.loads.RL + susp.loads.RR;
    const totalLoadSum = Math.max(100, frontLoadSum + rearLoadSum);
    const brakeBiasFront = clamp(frontLoadSum / totalLoadSum + 0.06, 0.58, 0.76);
    const footBrakeFrontAxle = input.brake * maxBrakeTorqueTotal * brakeBiasFront;
    const footBrakeRearAxle = input.brake * maxBrakeTorqueTotal * (1 - brakeBiasFront);
    const handbrakeR = input.handbrake * maxBrakeTorqueTotal * 0.52;

    // 6. Compute forces at each of the 4 wheels
    const fCamberRad = this.setup.frontCamberDeg * DEG2RAD;
    const rCamberRad = this.setup.rearCamberDeg * DEG2RAD;
    const fToeRad = this.setup.frontToeDeg * DEG2RAD;
    const rToeRad = this.setup.rearToeDeg * DEG2RAD;

    let sumFxCar = 0; // +X Left
    let sumFzCar = 0; // +Z Forward
    let sumYawTorque = 0; // +Y CCW (turning Left)

    const camberGain = 0.85; // suspension roll-to-camber transfer ratio

    const effectiveWeather =
      this.currentSurfaceMuScale < 0.99
        ? { ...this.weather, surfaceMu: this.weather.surfaceMu * this.currentSurfaceMuScale }
        : this.weather;

    for (const key of WHEEL_KEYS) {
      const w = this.wheelOffsets[key];
      const toeRad = w.isFront ? fToeRad : rToeRad;
      const staticCamber = w.isFront ? fCamberRad : rCamberRad;

      // Wheel heading relative to car: toe-in (>0) points front of tire inward toward X=0
      const wheelYaw = (w.isFront ? this.steerAngle : 0) - w.side * toeRad;
      const cosW = Math.cos(wheelYaw);
      const sinW = Math.sin(wheelYaw);

      // Velocity of wheel hub in car frame due to chassis translation + yaw rotation (v = v_cg + omega x r)
      // omega = (0, yawRate, 0), r = (x, 0, z) => omega x r = (+yawRate * z, 0, -yawRate * x)
      const vHubX = this.localVx + this.yawRate * w.z;
      const vHubZ = this.localVz - this.yawRate * w.x;

      // Transform hub velocity into wheel local frame (wheel forward = (sinW, cosW), wheel left = (cosW, -sinW))
      const vzWheel = vHubX * sinW + vHubZ * cosW;
      const vxWheel = vHubX * cosW - vHubZ * sinW;

      // Effective dynamic camber relative to road surface (body roll shifts outer wheel positively)
      const effectiveCamber = staticCamber - w.side * susp.roll * camberGain;

      // Tire friction circle forces in wheel local frame
      const { fx: fLatW, fy: fLonW, lonTorqueStiffness } = this.tires.computeForces(
        key,
        susp.loads[key],
        vxWheel,
        vzWheel,
        this.wheelOmega[key],
        this.wheelRadius,
        effectiveCamber,
        w.side,
        effectiveWeather,
        dt
      );

      // Update wheel angular velocity (drive - tire reaction - brakes - rolling resistance)
      // Load-proportioned per-wheel EBD + progressive ABS on foot brake prevents trail-braking lockup spins
      const axleLoadSum = w.isFront ? frontLoadSum : rearLoadSum;
      const wheelLoadShare = axleLoadSum > 100 ? clamp(susp.loads[key] / axleLoadSum, 0.22, 0.78) : 0.5;
      let footBrakeWheel = (w.isFront ? footBrakeFrontAxle : footBrakeRearAxle) * wheelLoadShare;
      if (footBrakeWheel > 1 && speedMag > 4.0) {
        const prevSlipRatio = this.tires.state[key].slipRatio;
        if (prevSlipRatio < -0.14) {
          const absFactor = clamp(1.0 - (-prevSlipRatio - 0.14) * 5.2, 0.12, 1.0);
          footBrakeWheel *= absFactor;
        }
      }
      // Per-wheel brake-TCS assist: gently clamps an overspinning driven wheel back into optimal slip window
      let tcsBrakeNm = 0;
      const isDrivenWheel = w.isFront ? fDriveShare > 0 : rDriveShare > 0;
      if (tcsLevel > 0 && isDrivenWheel && input.throttle > 0.05 && input.handbrake < 0.2) {
        const tcsSlipTargets = [0, 0.16, 0.125, 0.095, 0.07, 0.05];
        const wheelSlip = this.tires.state[key].slipRatio;
        if (wheelSlip > tcsSlipTargets[tcsLevel]) {
          const excess = wheelSlip - tcsSlipTargets[tcsLevel];
          tcsBrakeNm = Math.min(maxBrakeTorqueTotal * 0.45, excess * this.mass * (1.1 + tcsLevel * 0.55));
        }
      }
      const brakeNm = (w.isFront ? footBrakeWheel : footBrakeWheel + handbrakeR) + tcsBrakeNm;
      const engBrakeShare = (w.isFront ? fDriveShare : rDriveShare) * 0.5 * engOut.engineBrakingNm;
      const tireReactionTorque = fLonW * this.wheelRadius;
      const rollingDragNm = susp.loads[key] * 0.011 * this.wheelRadius * Math.sign(this.wheelOmega[key]);

      let netWheelTorque = wheelDriveTorque[key] - tireReactionTorque - rollingDragNm;

      // Apply opposing brake + engine braking torque cleanly without reversing spin past 0
      const totalOpposingNm = brakeNm + engBrakeShare;
      if (Math.abs(this.wheelOmega[key]) > 0.25) {
        netWheelTorque -= Math.sign(this.wheelOmega[key]) * totalOpposingNm;
      } else if (Math.abs(wheelDriveTorque[key]) < totalOpposingNm) {
        this.wheelOmega[key] = 0;
        netWheelTorque = 0;
      }

      const prevOmega = this.wheelOmega[key];
      // Semi-implicit wheel angular integration prevents explicit Euler oscillation under extreme high-speed downforce
      const effectiveWheelInertia = this.wheelInertia + dt * lonTorqueStiffness;
      this.wheelOmega[key] += (netWheelTorque / effectiveWheelInertia) * dt;
      // Prevent brake from oscillating wheel omega sign near standstill
      if (brakeNm > 50 && prevOmega * this.wheelOmega[key] < 0) {
        this.wheelOmega[key] = 0;
      }
      // Sanity clamp to prevent numeric overflow without imposing an artificial top-speed wall
      this.wheelOmega[key] = Math.max(-400, Math.min(1500, this.wheelOmega[key]));
      this.wheelSpinAngle[key] += this.wheelOmega[key] * dt;

      // Rotate wheel forces back into car frame (+X Left, +Z Forward)
      const fxCar = fLatW * cosW + fLonW * sinW;
      const fzCar = -fLatW * sinW + fLonW * cosW;

      sumFxCar += fxCar;
      sumFzCar += fzCar;

      // Yaw torque around +Y: (r x F)_y = z * Fx - x * Fz
      sumYawTorque += w.z * fxCar - w.x * fzCar;
    }

    // 7. Aerodynamic drag, off-track gravel/grass drag, toe scrub & real track slope gravity
    if (speedMag > 0.05) {
      const toeScrubDrag = (Math.abs(this.setup.frontToeDeg) + Math.abs(this.setup.rearToeDeg)) * 18 * speedMag;
      const offTrackDrag = this.currentExtraDrag * Math.min(1, speedMag * 0.25) + this.currentExtraDrag * 0.022 * speedMag;
      const totalDrag = dragForceN + toeScrubDrag + offTrackDrag;
      sumFxCar -= (this.localVx / speedMag) * totalDrag;
      sumFzCar -= (this.localVz / speedMag) * totalDrag;
    }

    // Gravitational hill slope component along car forward axis
    sumFzCar += this.mass * this.currentSlopeAccelLon;

    // High-speed aerodynamic yaw damping, weathervane directional stability & oversteer rate damping
    const massScale = this.mass / 1280;
    const aeroYawDamp = (120 + speedMag * 20 + vSq * 0.22) * massScale;
    sumYawTorque -= this.yawRate * aeroYawDamp;

    if (this.localVz > 12) {
      // Aerodynamic weathervane restoring torque (center of lateral pressure behind CG straightens excess sideslip)
      const rearAeroRatio = 1 + Math.min(2.5, (this.rearDownforceN / Math.max(1, this.mass * 9.80665)) * 0.85);
      const weathervaneBeta = Math.max(0, absBeta - 0.045);
      sumYawTorque +=
        Math.sign(beta) * weathervaneBeta * vSq * 1.45 * massScale * rearAeroRatio * handbrakeAssistMask;

      // Active high-speed oversteer damping: acts only when yaw rotation is diverging away from travel direction
      if (isOversteering && absBeta > 0.038) {
        const oversteerSeverity = clamp((absBeta - 0.038) * 8.0, 0, 1.6);
        const oversteerDampTorque =
          this.yawRate * this.yawInertia * (2.8 + 3.6 * highSpeedFactor) * oversteerSeverity * handbrakeAssistMask;
        sumYawTorque -= oversteerDampTorque;
      }
    }

    // 8. Integrate linear & angular motion
    const axLocal = sumFxCar / this.mass;
    const azLocal = sumFzCar / this.mass;

    // Smooth acceleration values for weight transfer & G-meter
    this.lonAccel += (azLocal - this.lonAccel) * Math.min(1, dt * 16);
    this.latAccel += (axLocal - this.latAccel) * Math.min(1, dt * 16);

    // Convert car-frame forces back to world coordinates
    const axWorld = axLocal * cosH + azLocal * sinH;
    const azWorld = -axLocal * sinH + azLocal * cosH;

    this.vxWorld += axWorld * dt;
    this.vzWorld += azWorld * dt;
    this.yawRate += (sumYawTorque / this.yawInertia) * dt;

    // Clean standstill hold when stopped with brake pressed or very tiny drift
    const newSpeed = Math.hypot(this.vxWorld, this.vzWorld);
    if (newSpeed < 0.08 && input.throttle < 0.04) {
      this.vxWorld *= 0.85;
      this.vzWorld *= 0.85;
      this.yawRate *= 0.8;
      if (newSpeed < 0.015) {
        this.vxWorld = 0;
        this.vzWorld = 0;
        this.yawRate = 0;
      }
    }

    this.heading += this.yawRate * dt;
    this.position.x += this.vxWorld * dt;
    this.position.z += this.vzWorld * dt;

    // 9. Query surface elevation, slope, surface type & guardrail/bridge parapet collisions
    if (this.surfaceSampler) {
      const sample = this.surfaceSampler(this.position.x, this.position.z, this.position.y, this.trackHint);
      if (sample) {
        this.lastSurfaceSample = sample;
        this.position.y = sample.y;
        this.trackHint = sample.trackHint ?? this.trackHint;
        this.currentSurfaceMuScale = sample.surfaceMuScale ?? 1.0;
        this.currentExtraDrag = sample.extraRollingDrag ?? 0;

        // Project track slope onto car forward & left axes for authentic hill climb & pitch/roll tilt
        const fwdDotTan = sinH * sample.tangentX + cosH * sample.tangentZ;
        const leftDotTan = cosH * sample.tangentX - sinH * sample.tangentZ;
        const slopeSin = Math.sin(sample.trackSlopeRad || 0);
        this.currentSlopeAccelLon = -9.80665 * slopeSin * fwdDotTan;

        const targetGroundPitch = -(sample.trackSlopeRad || 0) * fwdDotTan;
        const targetGroundRoll = (sample.trackSlopeRad || 0) * leftDotTan;
        this.groundPitch += (targetGroundPitch - this.groundPitch) * Math.min(1, dt * 16);
        this.groundRoll += (targetGroundRoll - this.groundRoll) * Math.min(1, dt * 16);

        // Guardrail / Bridge parapet containment collision
        if (sample.barrierHit) {
          const hit = sample.barrierHit;
          this.position.x += hit.pushX;
          this.position.z += hit.pushZ;

          // Reflect/damp velocity component moving into the barrier while preserving tangential glide
          const vDotN = this.vxWorld * hit.normalX + this.vzWorld * hit.normalZ;
          if (vDotN < 0) {
            const restitution = 0.25;
            this.vxWorld -= (1 + restitution) * vDotN * hit.normalX;
            this.vzWorld -= (1 + restitution) * vDotN * hit.normalZ;
            // Friction scrape along barrier wall
            this.vxWorld *= 0.94;
            this.vzWorld *= 0.94;
            this.yawRate *= 0.7;
          }
        }
      }
    } else {
      this.position.y = 0;
      this.position.x = clamp(this.position.x, -1100, 1100);
      this.position.z = clamp(this.position.z, -1100, 1100);
    }
  }

  getVisualState() {
    return {
      position: this.position,
      heading: this.heading,
      heave: this.suspension.heave,
      pitch: this.suspension.pitch + this.groundPitch,
      roll: this.suspension.roll + this.groundRoll,
      steerAngle: this.steerAngle,
      wheelCompressions: this.suspension.wheelCompressions,
      wheelSpinAngle: this.wheelSpinAngle,
      wheelOffsets: this.wheelOffsets,
    };
  }

  getTelemetry(input) {
    const engineSpec = getEngineById(this.setup.engineTypeId);
    const speedMs = Math.hypot(this.vxWorld, this.vzWorld);
    const totalDfKg = (this.frontDownforceN + this.rearDownforceN) / 9.80665;

    // Max tire slip utilization for future Phase 5 tire squeal sound
    let maxSlipUtil = 0;
    for (const k of WHEEL_KEYS) {
      maxSlipUtil = Math.max(maxSlipUtil, this.tires.state[k].gripUtilization);
    }

    return {
      speedKmh: speedMs * 3.6,
      speedMs,
      rpm: this.engine.rpm,
      revLimit: this.setup.revLimit,
      maxRpmScale: Math.ceil((engineSpec.maxRevLimit + 1000) / 1000) * 1000,
      gear: this.engine.gear,
      shiftMode: this.setup.shiftMode,
      powerPS: this.engine.currentPowerPS,
      torqueKgfm: this.engine.currentTorqueKgfm,
      throttle: input.throttle,
      brake: input.brake,
      handbrake: input.handbrake,
      steer: input.steer,
      // Sign convention for GT G-meter: Right turn (latAccel < 0) shifts ball Left; braking (lonAccel < 0) shifts ball Up
      latG: this.latAccel / 9.80665,
      lonG: this.lonAccel / 9.80665,
      downforceKg: totalDfKg,
      tires: this.tires.state,
      tireSpec: this.tires.spec,
      wheelLoads: this.suspension.wheelLoads,
      wheelCompressions: this.suspension.wheelCompressions,
      maxSlipUtil,
      drivetrain: this.setup.drivetrain,
      fuelL: this.fuelL,
      fuelCapacityL: this.fuelCapacityL,
      fuelFraction: this.fuelCapacityL > 0 ? this.fuelL / this.fuelCapacityL : 0,
      fuelRateLps: this.fuelRateLps,
      tcsLevel: clamp(Math.round(this.setup.tcsLevel ?? 0), 0, 5),
      tcsActive: this.tcsActive,
      tcsIntervention: this.tcsIntervention,
      lapTime: this.lapTime,
      bestLap: this.bestLap,
      lapCount: this.lapCount,
      worldPos: { x: this.position.x, y: this.position.y, z: this.position.z },
      heading: this.heading,
      surfaceSample: this.lastSurfaceSample,
    };
  }
}
