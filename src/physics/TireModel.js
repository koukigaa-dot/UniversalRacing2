import { getTireById } from '../config/defaults.js';

/**
 * 4-Wheel Tire Physics Model
 * - Combined-slip Friction Circle (Longitudinal + Lateral)
 * - Load sensitivity (realistic grip gain with load & diminishing returns on overload)
 * - Temperature curve (cold penalty, optimal window, overheat drop + accelerated wear)
 * - Wear progression & grip degradation
 * - Weather wetness & Rain tire (RW) drainage advantage
 * - Camber angle effect (cornering outer-wheel grip gain + straight-line braking trade-off)
 */
export class TireModel {
  constructor(tireId) {
    this.spec = getTireById(tireId);
    this.state = {
      FL: this._createWheelState(),
      FR: this._createWheelState(),
      RL: this._createWheelState(),
      RR: this._createWheelState(),
    };
  }

  _createWheelState() {
    return {
      temp: 62, // °C
      wear: 1.0, // 1.0 (new) -> 0.0 (bald)
      slipRatio: 0,
      slipAngle: 0,
      loadN: 3000,
      fx: 0,
      fy: 0,
      gripUtilization: 0, // 0..1+ (for audio squeal in Phase 5 & telemetry)
    };
  }

  applyTireId(tireId) {
    const next = getTireById(tireId);
    if (next.id !== this.spec.id) {
      this.spec = next;
      // Fitting new tires in garage resets wear and sets warm pit-out temperature
      this.reset();
    }
  }

  reset() {
    const startTemp = Math.round((this.spec.optTempMin + this.spec.optTempMax) * 0.42);
    for (const k of ['FL', 'FR', 'RL', 'RR']) {
      this.state[k] = {
        ...this._createWheelState(),
        temp: startTemp,
      };
    }
  }

  /**
   * Temperature grip multiplier [0.76 .. 1.00] and overheat wear multiplier.
   */
  _getThermalFactors(temp) {
    const { optTempMin, optTempMax } = this.spec;
    let gripFactor = 1.0;
    let overheatWearMult = 1.0;

    if (temp < optTempMin) {
      const deficit = Math.min(50, optTempMin - temp);
      gripFactor = 1.0 - (deficit / 50) * 0.22;
    } else if (temp > optTempMax) {
      const excess = temp - optTempMax;
      gripFactor = Math.max(0.72, 1.0 - excess * 0.0085);
      overheatWearMult = 1.0 + excess * 0.045;
    }

    return { gripFactor, overheatWearMult };
  }

  /**
   * Wear grip multiplier [0.68 .. 1.00]
   */
  _getWearGripFactor(wear) {
    if (wear > 0.2) {
      return 0.84 + 0.16 * ((wear - 0.2) / 0.8);
    }
    return 0.66 + 0.18 * (wear / 0.2);
  }

  /**
   * Computes forces (in wheel local coordinates: +X right, +Z forward) and updates temp & wear.
   * @param {string} wheelKey 'FL'|'FR'|'RL'|'RR'
   * @param {number} loadN Vertical load Fz in Newtons (>= 0)
   * @param {number} vxLocal Lateral velocity of wheel hub in wheel frame (m/s, +right)
   * @param {number} vzLocal Longitudinal velocity of wheel hub in wheel frame (m/s, +forward)
   * @param {number} wheelOmega Wheel spin angular velocity (rad/s)
   * @param {number} wheelRadius Tire radius (m)
   * @param {number} effectiveCamberRad Signed effective camber in radians (negative = top leaned inward relative to car)
   * @param {number} sideSign +1 for Left wheel, -1 for Right wheel
   * @param {object} weather Weather preset ({ surfaceMu, wetness })
   * @param {number} dt Physics timestep
   */
  computeForces(
    wheelKey,
    loadN,
    vxLocal,
    vzLocal,
    wheelOmega,
    wheelRadius,
    effectiveCamberRad,
    sideSign,
    weather,
    dt
  ) {
    const st = this.state[wheelKey];
    st.loadN = Math.max(0, loadN);

    if (st.loadN <= 10) {
      st.fx = 0;
      st.fy = 0;
      st.slipRatio = 0;
      st.slipAngle = 0;
      st.gripUtilization = 0;
      this._updateTemperature(st, 0, Math.abs(vzLocal), weather, dt, 1.0);
      return { fx: 0, fy: 0, lonTorqueStiffness: 0, lonForceStiffness: 0, latForceStiffness: 0 };
    }

    // 1. Effective compound & weather μ
    const wet = weather.wetness;
    const compoundMu = this.spec.grip * (1 - wet) + this.spec.wetGrip * wet;
    // Rain tire gets a small bonus on standing water vs dry surfaceMu drop
    const surfaceMu =
      this.spec.id === 'RW' && wet > 0.25
        ? Math.min(1.0, weather.surfaceMu + wet * 0.28)
        : weather.surfaceMu;

    const { gripFactor: tempMult, overheatWearMult } = this._getThermalFactors(st.temp);
    const wearMult = this._getWearGripFactor(st.wear);

    // 2. Load sensitivity: moderate load boosts grip strongly; heavy overload has gentle falloff
    const refLoad = 3600; // N (~367 kg nominal wheel load)
    const loadRatio = st.loadN / refLoad;
    const loadSensitivity = Math.max(0.80, 1.05 - 0.072 * loadRatio);

    const baseMaxForce = st.loadN * compoundMu * surfaceMu * tempMult * wearMult * loadSensitivity;

    // 3. Slip Ratio (longitudinal) & Slip Angle (lateral) with low-speed relaxation regularization
    const vWheelSurface = wheelOmega * wheelRadius;
    const speedMag = Math.hypot(vzLocal, vxLocal);
    const vDenomLon = Math.max(3.0, Math.abs(vzLocal));
    const slipRatio = Math.max(-1.5, Math.min(1.5, (vWheelSurface - vzLocal) / vDenomLon));

    const vDenomLat = Math.max(2.0, Math.abs(vzLocal));
    const slipAngle = Math.atan2(-vxLocal, vDenomLat); // positive when steering generates +X lateral restoring force

    st.slipRatio = slipRatio;
    st.slipAngle = slipAngle;

    // 4. Camber effect on lateral vs longitudinal contact patch
    // When cornering, the outside wheel resists roll best with negative camber (~ -2° to -3.5°).
    // effectiveCamberRad is already adjusted by body roll & wheel side in Suspension/VehiclePhysics!
    const absCamberDeg = Math.min(8, Math.abs((effectiveCamberRad * 180) / Math.PI));
    // Straight-line longitudinal grip slightly reduced by extreme static camber
    const camberLonFactor = 1.0 - Math.min(0.06, absCamberDeg * 0.0085);

    // Lateral grip peaks when effective camber leans slightly into the corner force direction.
    // Three.js car frame: +X = Left, -X = Right. sideSign: +1 Left, -1 Right.
    // Turning Right -> lateralDir = -1 (-X force); Left outer wheel (+1) leaning inward (effectiveCamber < 0) leans into the turn -> product > 0!
    const lateralDir = Math.sign(slipAngle) || 0;
    const camberAlignment = effectiveCamberRad * sideSign * lateralDir;
    // Optimal alignment around ~1.2 deg (~0.02 rad) into the turn; excessive camber (>6 deg) starts losing contact patch
    const excessCamberPenalty = Math.max(0, absCamberDeg - 4.2) * 0.018;
    const camberLatFactor = Math.max(
      0.84,
      Math.min(
        1.12,
        1.0 + Math.sin(Math.max(-0.22, Math.min(0.22, camberAlignment * 3.5))) * 0.11 - excessCamberPenalty
      )
    );

    // Subtle camber thrust (coning force pushing toward lean direction: negative camber pushes inward)
    const camberThrustN = effectiveCamberRad * sideSign * st.loadN * 0.14;

    const maxLonForce = baseMaxForce * camberLonFactor;
    const maxLatForce = baseMaxForce * camberLatFactor;

    // 5. Pacejka-style Magic Formula normalized force curves
    // Progressive lateral plateau prevents abrupt snap-oversteer cliffs at high speed
    const B_lon = 10.2;
    const C_lon = 1.40;
    const B_lat = 7.8;
    const C_lat = 1.28;

    const normLon = Math.sin(C_lon * Math.atan(B_lon * slipRatio));
    const normLat = Math.sin(C_lat * Math.atan(B_lat * slipAngle));

    let fzDesired = normLon * maxLonForce; // longitudinal (+Z forward)
    let fxDesired = normLat * maxLatForce + camberThrustN; // lateral (+X right)

    // Smooth low-speed damping to prevent jitter near 0 m/s
    if (speedMag < 0.8) {
      const lowSpeedBlend = speedMag / 0.8;
      fxDesired *= lowSpeedBlend;
    }

    // 6. Friction Circle (Combined Slip Elliptical Clamp)
    const ux = maxLatForce > 1 ? fxDesired / maxLatForce : 0;
    const uz = maxLonForce > 1 ? fzDesired / maxLonForce : 0;
    const combinedMag = Math.hypot(ux, uz);
    st.gripUtilization = combinedMag;

    let circleScale = 1.0;
    if (combinedMag > 1.0) {
      // Smooth progressive post-peak falloff when sliding past friction circle limit
      const slideDrop = Math.max(0.89, 1.0 - (combinedMag - 1.0) * 0.055);
      circleScale = slideDrop / combinedMag;
      fxDesired *= circleScale;
      fzDesired *= circleScale;
    }

    // Positive linearized stiffnesses for unconditionally stable semi-implicit wheel & chassis integration
    const bSlip = B_lon * slipRatio;
    const dNormLonDSlip = (B_lon * C_lon) / (1 + bSlip * bSlip);
    const lonForceStiffness = (maxLonForce * circleScale * dNormLonDSlip) / vDenomLon;
    const lonTorqueStiffness = lonForceStiffness * wheelRadius * wheelRadius;

    const bAlpha = B_lat * slipAngle;
    const dNormLatDAlpha = (B_lat * C_lat) / (1 + bAlpha * bAlpha);
    const latForceStiffness = (maxLatForce * circleScale * dNormLatDAlpha) / vDenomLat;

    st.fx = fxDesired;
    st.fy = fzDesired; // stored as longitudinal force in wheel frame

    // 7. Tire Heating & Wear
    const slipPower =
      Math.abs(fzDesired * (vWheelSurface - vzLocal)) +
      Math.abs(fxDesired * vxLocal);

    this._updateTemperature(st, slipPower, speedMag, weather, dt, overheatWearMult);

    // Wear scales with slip energy, compound wearRate, and overheat multiplier (tuned for multi-lap endurance feel)
    const wearDelta =
      (slipPower * 0.0000000095 + speedMag * 0.00000065) *
      this.spec.wearRate *
      overheatWearMult *
      dt;
    st.wear = Math.max(0, st.wear - wearDelta);

    return { fx: fxDesired, fy: fzDesired, lonTorqueStiffness, lonForceStiffness, latForceStiffness };
  }

  _updateTemperature(st, slipPowerW, speedMs, weather, dt) {
    const ambientTemp = weather.wetness > 0.3 ? 18 : 28;
    const heatIn = slipPowerW * 0.000115 * this.spec.heatRate;
    const coolingCoeff = 0.042 + speedMs * 0.0036 + weather.wetness * 0.085;
    const heatOut = (st.temp - ambientTemp) * coolingCoeff;

    st.temp += (heatIn - heatOut) * dt;
    st.temp = Math.max(15, Math.min(148, st.temp));
  }
}
