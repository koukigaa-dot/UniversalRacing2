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

    // 1. Speed-sensitive steering (full lock at low speed, refined precision at 250+ km/h)
    const maxSteerLow = 0.56; // ~32 deg
    const speedSteerScale = 1 / (1 + speedMag * speedMag * 0.00145);
    const targetSteerAngle = -input.steer * Math.max(0.075, maxSteerLow * speedSteerScale);
    // Gentle self-aligning assistance when counter-steering a slide
    this.steerAngle += (targetSteerAngle - this.steerAngle) * Math.min(1, dt * 18);

    // 2. Aerodynamics (Downforce & Drag proportional to v^2)
    // Rear wing/diffuser naturally produces slightly higher effective downforce per unit than front splitter for high-speed stability
    const vForwardPos = Math.max(0, this.localVz);
    const vSq = vForwardPos * vForwardPos;
    this.frontDownforceN = (this.setup.downforceFront + this.cat.baseDownforce * 16) * 0.0040 * vSq;
    this.rearDownforceN = (this.setup.downforceRear + this.cat.baseDownforce * 24) * 0.0052 * vSq;

    const totalDfSetting = this.setup.downforceFront + this.setup.downforceRear;
    const airDensityHalf = 0.6125; // 0.5 * 1.225 kg/m^3
    const aeroDragArea = this.cat.baseDragArea + totalDfSetting * 0.00088;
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

    const engOut = this.engine.update(dt, input.throttle, input.brake, drivenOmega, this.localVz);

    // Distribute drive torque with mild LSD bias (prevents single unloaded inner wheel from spinning away all torque)
    const wheelDriveTorque = { FL: 0, FR: 0, RL: 0, RR: 0 };
    const totalDriveNm = engOut.wheelTorqueNm;
    const lsdLock = 0.35;

    if (fDriveShare > 0) {
      const fTotal = totalDriveNm * fDriveShare;
      const diffOmega = this.wheelOmega.FL - this.wheelOmega.FR;
      const lsdTransfer = Math.max(-0.25, Math.min(0.25, -diffOmega * 0.04)) * lsdLock * Math.abs(fTotal);
      wheelDriveTorque.FL = fTotal * 0.5 + lsdTransfer;
      wheelDriveTorque.FR = fTotal * 0.5 - lsdTransfer;
    }
    if (rDriveShare > 0) {
      const rTotal = totalDriveNm * rDriveShare;
      const diffOmega = this.wheelOmega.RL - this.wheelOmega.RR;
      const lsdTransfer = Math.max(-0.25, Math.min(0.25, -diffOmega * 0.04)) * lsdLock * Math.abs(rTotal);
      wheelDriveTorque.RL = rTotal * 0.5 + lsdTransfer;
      wheelDriveTorque.RR = rTotal * 0.5 - lsdTransfer;
    }

    // 5. Braking & Handbrake torques (front-biased hydraulic brakes + rear handbrake lock)
    const maxBrakeTorqueTotal = this.mass * 4.4; // generous realistic deceleration (~1.1-1.5G on slicks)
    const brakeBiasFront = 0.62;
    const footBrakeF = input.brake * maxBrakeTorqueTotal * brakeBiasFront * 0.5;
    const footBrakeR = input.brake * maxBrakeTorqueTotal * (1 - brakeBiasFront) * 0.5;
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
      const { fx: fLatW, fy: fLonW } = this.tires.computeForces(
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
      const brakeNm = (w.isFront ? footBrakeF : footBrakeR + handbrakeR);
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
      this.wheelOmega[key] += (netWheelTorque / this.wheelInertia) * dt;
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

    // Gentle aerodynamic yaw damping at high speed
    sumYawTorque -= this.yawRate * (120 + speedMag * 18);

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
      lapTime: this.lapTime,
      bestLap: this.bestLap,
      lapCount: this.lapCount,
      worldPos: { x: this.position.x, y: this.position.y, z: this.position.z },
      heading: this.heading,
      surfaceSample: this.lastSurfaceSample,
    };
  }
}
