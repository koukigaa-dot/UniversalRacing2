import {
  DRIVETRAINS,
  ENGINE_LAYOUTS,
  getCategoryById,
  getChargerCount,
  getEffectiveEngineSpec,
  getTransmissionById,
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
    this.currentSlopeAccelLat = 0;
    this.currentBankRad = 0;
    this.currentBankLeftDot = 1;
    this.currentBankFwdDot = 0;
    this.currentBankNormalBoostN = 0;
    this._sonicArmed = true;
    this._pendingSonicBoom = false;
    this.currentMach = 0;
    this.speedOfSoundMs = 345.8;

    // Immediately align spawn height & pitch/roll to banked or sloped track surfaces
    if (this.surfaceSampler) {
      const s0 = this.surfaceSampler(this.position.x, this.position.z, this.position.y, this.trackHint);
      if (s0) {
        this.lastSurfaceSample = s0;
        this.position.y = s0.y;
        this.trackHint = s0.trackHint ?? this.trackHint;
        const sinH = Math.sin(this.heading);
        const cosH = Math.cos(this.heading);
        const fwdDotTan = sinH * s0.tangentX + cosH * s0.tangentZ;
        const leftDotTan = cosH * s0.tangentX - sinH * s0.tangentZ;
        const lx = s0.leftX ?? -s0.tangentZ;
        const lz = s0.leftZ ?? s0.tangentX;
        const fwdDotLeft = sinH * lx + cosH * lz;
        const leftDotLeft = cosH * lx - sinH * lz;
        const bRad = s0.bankRad || 0;
        this.currentBankRad = bRad;
        this.currentBankLeftDot = leftDotLeft;
        this.currentBankFwdDot = fwdDotLeft;
        this.groundPitch = -(s0.trackSlopeRad || 0) * fwdDotTan + bRad * fwdDotLeft;
        this.groundRoll = (s0.trackSlopeRad || 0) * leftDotTan - bRad * leftDotLeft;
      }
    }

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

  /**
   * Deterministic fixed-tick step (default 2 substeps = exact 1/60s tick at 120Hz physics).
   * Used by live recording & replay playback for bit-exact reproduction.
   */
  stepFixed(input, substeps = 2) {
    const dtTotal = FIXED_DT * substeps;
    this.lapTime += dtTotal;
    for (let i = 0; i < substeps; i++) {
      this._step(FIXED_DT, input);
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
    // Full lock (~32 deg) for tight hairpins, ultra-steady precision all the way past supersonic speeds (1500+ km/h)
    const maxSteerLow = 0.56;
    const minSteerFloor = speedMag > 130 ? 0.012 : 0.046;
    const speedSteerLimit = Math.max(
      minSteerFloor,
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

    // 2. Aerodynamics (Downforce & Drag proportional to v^2 below 450 km/h; streamlined ground-effect envelope for supersonic runs)
    const vForwardPos = Math.max(0, this.localVz);
    const vSq = vForwardPos * vForwardPos;
    const dfVSq = Math.min(vSq, 165 * 165); // Cap extreme supersonic downforce so suspension stays composed at 1500+ km/h
    // Drag-free underbody Venturi ground-effect above 110 m/s (~400 km/h) keeps tires planted for 1500+ km/h traction
    const supersonicGroundEffectN = vForwardPos > 110
      ? Math.min(28000, (vForwardPos - 110) * 110)
      : 0;
    this.frontDownforceN = (this.setup.downforceFront + this.cat.baseDownforce * 16) * 0.0022 * dfVSq + supersonicGroundEffectN * 0.46;
    this.rearDownforceN = (this.setup.downforceRear + this.cat.baseDownforce * 24) * 0.0029 * dfVSq + supersonicGroundEffectN * 0.54;

    // Active Rear Suction Fan (Red Bull X2014 Fan Car): speed-independent ground-effect suction scaling with engine RPM (zero aero drag!)
    if (this.cat.fanSuctionN > 0 && this.fuelL > 0.0001) {
      const rpmFrac = clamp((this.engine.rpm - 1000) / Math.max(1000, this.setup.revLimit - 1000), 0, 1);
      const fanSuctionTotal = this.cat.fanSuctionN * (0.42 + 0.58 * rpmFrac);
      this.frontDownforceN += fanSuctionTotal * 0.44;
      this.rearDownforceN += fanSuctionTotal * 0.56;
    }

    const totalDfSetting = this.setup.downforceFront + this.setup.downforceRear;
    const airDensityHalf = 0.6125; // 0.5 * 1.225 kg/m^3
    const aeroDragArea = this.cat.baseDragArea + totalDfSetting * 0.00026;
    // Exact v^2 drag up to 125 m/s (450 km/h); streamlined compression above 125 m/s allows hyper-tuned builds to break Mach 1+ & 1500+ km/h
    const effectiveDragV = speedMag <= 125 ? speedMag : 125 + Math.sqrt((speedMag - 125) * 14);
    const dragForceN = airDensityHalf * aeroDragArea * effectiveDragV * effectiveDragV;

    // 3. Suspension & 4-wheel vertical loads Fz (including banked-oval centripetal normal load boost & road-plane G)
    const bankCos = Math.cos(this.currentBankRad);
    const bankSin = Math.sin(this.currentBankRad);
    const frontBankN = this.currentBankNormalBoostN * this.suspension.frontWeightRatio;
    const rearBankN = this.currentBankNormalBoostN * this.suspension.rearWeightRatio;
    const latAccelRoadPlane = this.latAccel * bankCos - 9.80665 * bankSin * this.currentBankLeftDot;
    const lonAccelRoadPlane = this.lonAccel * bankCos - 9.80665 * bankSin * this.currentBankFwdDot;
    const susp = this.suspension.update(
      dt,
      lonAccelRoadPlane,
      latAccelRoadPlane,
      this.frontDownforceN + frontBankN,
      this.rearDownforceN + rearBankN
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
      const isExtremeTorque = (this.setup.maxTorque || 0) > 5000;
      const tcsMaxCuts = isExtremeTorque
        ? [0, 0.94, 0.975, 0.988, 0.994, 0.998]
        : [0, 0.72, 0.80, 0.86, 0.90, 0.92];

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

    // 4c. Fuel consumption proportional to power output & throttle demand (capped gently at extreme multi-thousand PS builds)
    if (hasFuel) {
      const effectiveFuelPS = Math.min(3500, Math.max(0, engOut.powerPS));
      const rawBurn =
        (0.0006 + Math.pow(effectiveFuelPS, 0.90) * 0.00032) *
        (0.22 + 0.78 * engineThrottle);
      const burnRateLps = Math.min(0.38, rawBurn);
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

    // 5. Braking & Handbrake torques (load-proportional EBD + user brake power 50-200% + front safety margin + rear handbrake lock)
    const brakePowerScale = clamp(this.setup.brakePowerPct ?? 100, 50, 200) / 100;
    const baseBrakeTorqueTotal = this.mass * (this.cat.brakeTorquePerKg || 4.4);
    const maxBrakeTorqueTotal = baseBrakeTorqueTotal * brakePowerScale;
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
    let sumLonStiffness = 0;
    let sumLatStiffness = 0;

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
      const { fx: fLatW, fy: fLonW, lonTorqueStiffness, lonForceStiffness, latForceStiffness } = this.tires.computeForces(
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
      sumLonStiffness += lonForceStiffness;
      sumLatStiffness += latForceStiffness;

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
      const freeRollOmega = vzWheel / this.wheelRadius;
      if (
        tcsLevel > 0 &&
        isDrivenWheel &&
        input.throttle > 0.05 &&
        input.handbrake < 0.2 &&
        this.wheelOmega[key] > Math.max(4.0, freeRollOmega + 1.5)
      ) {
        const tcsSlipTargets = [0, 0.16, 0.125, 0.095, 0.07, 0.05];
        const wheelSlip = this.tires.state[key].slipRatio;
        if (wheelSlip > tcsSlipTargets[tcsLevel]) {
          const excess = wheelSlip - tcsSlipTargets[tcsLevel];
          const rawTcsBrake = Math.min(baseBrakeTorqueTotal * 0.35, excess * this.mass * (0.9 + tcsLevel * 0.45));
          const maxSafeTcsBrake = Math.max(
            0,
            (this.wheelOmega[key] - Math.max(2.0, freeRollOmega)) * (this.wheelInertia / dt) * 0.5
          );
          tcsBrakeNm = Math.min(rawTcsBrake, maxSafeTcsBrake);
        }
      }
      const driverBrakeNm = w.isFront ? footBrakeWheel : footBrakeWheel + handbrakeR;
      const brakeNm = driverBrakeNm + tcsBrakeNm;
      const engBrakeShare = (w.isFront ? fDriveShare : rDriveShare) * 0.5 * engOut.engineBrakingNm;
      const tireReactionTorque = fLonW * this.wheelRadius;
      const rollingDragNm = susp.loads[key] * 0.011 * this.wheelRadius * Math.sign(this.wheelOmega[key]);

      let netWheelTorque = wheelDriveTorque[key] - tireReactionTorque - rollingDragNm;

      // Apply opposing brake + engine braking torque cleanly without reversing spin past 0
      const totalOpposingNm = brakeNm + engBrakeShare;
      if (Math.abs(this.wheelOmega[key]) > 0.25) {
        netWheelTorque -= Math.sign(this.wheelOmega[key]) * totalOpposingNm;
      } else if (Math.abs(wheelDriveTorque[key]) < driverBrakeNm + engBrakeShare) {
        this.wheelOmega[key] = 0;
        netWheelTorque = 0;
      }

      const prevOmega = this.wheelOmega[key];
      // Semi-implicit wheel angular integration prevents explicit Euler oscillation under extreme high-speed downforce
      // Include reflected rotating inertia for massive ultra-low-RPM marine-class flywheels on driven wheels
      const reflectedDriveInertia = isDrivenWheel && this.engine.idleRpm < 500 ? 24.0 : 0;
      const effectiveWheelInertia = this.wheelInertia + reflectedDriveInertia + dt * lonTorqueStiffness;
      this.wheelOmega[key] += (netWheelTorque / effectiveWheelInertia) * dt;
      // Prevent brakes or engine braking from oscillating wheel omega sign near standstill
      if (totalOpposingNm > 20 && prevOmega * this.wheelOmega[key] < 0) {
        this.wheelOmega[key] = 0;
      }
      // Sanity clamp to prevent numeric overflow without imposing an artificial top-speed wall (supports 1500-4000+ km/h)
      this.wheelOmega[key] = Math.max(-400, Math.min(4500, this.wheelOmega[key]));
      this.wheelSpinAngle[key] += this.wheelOmega[key] * dt;

      // Rotate wheel forces back into car frame (+X Left, +Z Forward)
      const fxCar = fLatW * cosW + fLonW * sinW;
      const fzCar = -fLatW * sinW + fLonW * cosW;

      sumFxCar += fxCar;
      sumFzCar += fzCar;

      // Yaw torque around +Y: (r x F)_y = z * Fx - x * Fz
      sumYawTorque += w.z * fxCar - w.x * fzCar;
    }

    // Project road-plane tire forces onto horizontal XZ plane and add banked normal force centripetal/gravity pull
    if (Math.abs(this.currentBankRad) > 1e-4) {
      const ldl = this.currentBankLeftDot;
      const fdl = this.currentBankFwdDot;
      const tireAlongBank = sumFxCar * ldl + sumFzCar * fdl;
      const projDelta = tireAlongBank * (bankCos - 1);
      sumFxCar += projDelta * ldl;
      sumFzCar += projDelta * fdl;

      const totalRoadNormalN = Math.max(this.mass * 3.5, this.mass * 9.80665 + this.currentBankNormalBoostN);
      const bankHorizN = totalRoadNormalN * bankSin;
      sumFxCar += bankHorizN * ldl;
      sumFzCar += bankHorizN * fdl;
    }

    // 7. Aerodynamic drag, off-track gravel/grass drag, toe scrub & real track slope gravity
    if (speedMag > 0.05) {
      const toeScrubDrag = (Math.abs(this.setup.frontToeDeg) + Math.abs(this.setup.rearToeDeg)) * 18 * Math.min(speedMag, 120);
      const offTrackDrag = this.currentExtraDrag * Math.min(1, speedMag * 0.25) + this.currentExtraDrag * 0.022 * speedMag;
      const totalDrag = dragForceN + toeScrubDrag + offTrackDrag;
      sumFxCar -= (this.localVx / speedMag) * totalDrag;
      sumFzCar -= (this.localVz / speedMag) * totalDrag;
    }

    // Gravitational hill slope component along car forward & lateral axes
    sumFzCar += this.mass * this.currentSlopeAccelLon;
    sumFxCar += this.mass * this.currentSlopeAccelLat;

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

    // 8. Integrate linear & angular motion (semi-implicit effective mass prevents low-speed launch oscillation on ultra-light fan cars)
    const effectiveMassLat = this.mass + dt * sumLatStiffness;
    const effectiveMassLon = this.mass + dt * sumLonStiffness;
    const axLocal = sumFxCar / effectiveMassLat;
    const azLocal = sumFzCar / effectiveMassLon;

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

    // Mach number & Sonic Boom crossing detection (speed of sound varies realistically with air temperature)
    const airTempC = this.weather?.airTempC ?? 22;
    this.speedOfSoundMs = 331.3 + 0.606 * airTempC;
    this.currentMach = newSpeed / this.speedOfSoundMs;
    if (this._sonicArmed && this.currentMach >= 1.0) {
      this._sonicArmed = false;
      this._pendingSonicBoom = true;
    } else if (!this._sonicArmed && this.currentMach < 0.90) {
      this._sonicArmed = true;
    }

    // 9. Query surface elevation, slope, surface type & guardrail/bridge parapet collisions
    if (this.surfaceSampler) {
      const sample = this.surfaceSampler(this.position.x, this.position.z, this.position.y, this.trackHint);
      if (sample) {
        this.lastSurfaceSample = sample;
        this.position.y = sample.y;
        this.trackHint = sample.trackHint ?? this.trackHint;
        this.currentSurfaceMuScale = sample.surfaceMuScale ?? 1.0;
        this.currentExtraDrag = sample.extraRollingDrag ?? 0;

        // Project track slope & banking onto car forward & left axes for authentic hills, oval banking & pitch/roll tilt
        const fwdDotTan = sinH * sample.tangentX + cosH * sample.tangentZ;
        const leftDotTan = cosH * sample.tangentX - sinH * sample.tangentZ;
        const lx = sample.leftX ?? -sample.tangentZ;
        const lz = sample.leftZ ?? sample.tangentX;
        const fwdDotLeft = sinH * lx + cosH * lz;
        const leftDotLeft = cosH * lx - sinH * lz;

        const slopeSin = Math.sin(sample.trackSlopeRad || 0);
        this.currentSlopeAccelLon = -9.80665 * slopeSin * fwdDotTan;
        this.currentSlopeAccelLat = -9.80665 * slopeSin * leftDotTan;

        const bRad = sample.bankRad || 0;
        const bSin = Math.sin(bRad);
        const bCos = Math.cos(bRad);
        this.currentBankRad = bRad;
        this.currentBankLeftDot = leftDotLeft;
        this.currentBankFwdDot = fwdDotLeft;

        // Centripetal + gravity normal-force change on banked road (positive presses car firmly into 31° bank!)
        const horizAccelIntoBank = this.latAccel * leftDotLeft + this.lonAccel * fwdDotLeft;
        const rawBankNormalBoost = this.mass * (9.80665 * (bCos - 1) + horizAccelIntoBank * bSin);
        this.currentBankNormalBoostN = clamp(rawBankNormalBoost, -this.mass * 4.5, this.mass * 38.0);

        const targetGroundPitch = -(sample.trackSlopeRad || 0) * fwdDotTan + bRad * fwdDotLeft;
        const targetGroundRoll = (sample.trackSlopeRad || 0) * leftDotTan - bRad * leftDotLeft;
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
      groundPitch: this.groundPitch,
      groundRoll: this.groundRoll,
      suspPitch: this.suspension.pitch,
      suspRoll: this.suspension.roll,
      steerAngle: this.steerAngle,
      wheelCompressions: this.suspension.wheelCompressions,
      wheelSpinAngle: this.wheelSpinAngle,
      wheelOffsets: this.wheelOffsets,
    };
  }

  getTelemetry(input) {
    const engineSpec = getEffectiveEngineSpec(this.setup);
    const speedMs = Math.hypot(this.vxWorld, this.vzWorld);
    const totalDfKg = (this.frontDownforceN + this.rearDownforceN) / 9.80665;

    // Max tire slip utilization for future Phase 5 tire squeal sound
    let maxSlipUtil = 0;
    for (const k of WHEEL_KEYS) {
      maxSlipUtil = Math.max(maxSlipUtil, this.tires.state[k].gripUtilization);
    }

    // Compute theoretical top speed from current gear ratios, final drive, rev limit & wheel radius
    const txType = this.setup.transmissionType || 'SCT';
    let topGearRatio = 0.85;
    if (txType === 'CVT') {
      topGearRatio = getTransmissionById('CVT').minRatio || 0.58;
    } else if (Array.isArray(this.setup.gearRatios) && this.setup.gearRatios.length > 0) {
      const activeRatios = this.setup.gearRatios.slice(0, Math.max(1, this.setup.gearCount || this.setup.gearRatios.length));
      topGearRatio = Math.max(0.2, Math.min(...activeRatios));
    }
    const finalDrive = Math.max(0.5, this.setup.finalDrive || 3.8);
    const ratioScale = engineSpec.gearRatioScale ?? 1.0;
    const theoreticalTopKmh =
      ((this.setup.revLimit / (topGearRatio * finalDrive * ratioScale)) * 2 * Math.PI * this.wheelRadius * 60) / 1000;

    const maxRevCeiling = Math.max(engineSpec.maxRevLimit, this.setup.revLimit);
    const maxRpmScale =
      maxRevCeiling <= 500
        ? Math.ceil((maxRevCeiling + 10) / 20) * 20
        : Math.ceil((maxRevCeiling + 1000) / 1000) * 1000;

    const sonicBoomTriggered = this._pendingSonicBoom;
    this._pendingSonicBoom = false;

    return {
      speedKmh: speedMs * 3.6,
      speedMs,
      mach: this.currentMach || speedMs / (this.speedOfSoundMs || 344.6),
      speedOfSoundMs: this.speedOfSoundMs || 344.6,
      sonicBoomTriggered,
      theoreticalTopKmh,
      rpm: this.engine.rpm,
      idleRpm: engineSpec.idleRpm ?? 1000,
      revLimit: this.setup.revLimit,
      maxRpmScale,
      gear: this.engine.gear,
      transmissionType: this.setup.transmissionType || 'SCT',
      shiftMode: (this.setup.transmissionType === 'CVT') ? 'AT' : this.setup.shiftMode,
      isShifting: this.engine.shiftTimer > 0,
      cvtRatio: this.engine.cvtRatio,
      powerPS: this.engine.currentPowerPS,
      torqueKgfm: this.engine.currentTorqueKgfm,
      boostBar: this.engine.currentBoostBar,
      // Manifold pressure for turbo boost gauge: shows realistic intake vacuum (-0.55..0 bar) off-throttle -> +boostBar under load
      manifoldBar:
        this.setup.aspiration === 'TB'
          ? (this.engine.currentBoostBar > 0.02
              ? this.engine.currentBoostBar
              : -0.55 * (1 - input.throttle))
          : 0,
      maxBoostBar: this.setup.boostBar || 0,
      aspiration: this.setup.aspiration || 'NA',
      turboType: this.setup.turboType || 'mid',
      chargerCount: getChargerCount(this.setup),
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
      worldVel: {
        x: this.vxWorld,
        y: this.localVz * Math.sin(this.lastSurfaceSample?.trackSlopeRad || 0),
        z: this.vzWorld,
      },
      heading: this.heading,
      surfaceSample: this.lastSurfaceSample,
    };
  }
}
