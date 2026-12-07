import * as THREE from 'three';
import { getCategoryById } from '../config/defaults.js';
import { VehiclePhysics } from '../physics/VehiclePhysics.js';
import { buildVehicleBody, getVehicleVisualSpec } from './VehicleModelFactory.js';
import { createWheelAssembly } from './WheelFactory.js';

const WHEEL_KEYS = ['FL', 'FR', 'RL', 'RR'];

function disposeObject3D(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      if (child.geometry) child.geometry.dispose();
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      } else if (child.material) {
        child.material.dispose();
      }
    }
  });
}

/**
 * VehicleController: Bridges VehiclePhysics with procedural 10-category 3D bodies
 * and 5 swappable 3D wheel designs.
 * - Body color updates instantaneously without rebuilding meshes.
 * - Category, wheel design, and tire compound changes rebuild smoothly mid-drive.
 * - All 4 wheels & chassis share groundAlignGroup so banked ovals tilt flush with the asphalt.
 */
export class VehicleController {
  constructor(scene, initialSetup) {
    this.scene = scene;
    this.setup = initialSetup;
    this.physics = new VehiclePhysics(initialSetup);

    this.root = new THREE.Group();
    this.groundAlignGroup = new THREE.Group();
    this.chassisGroup = new THREE.Group();
    this.root.add(this.groundAlignGroup);
    this.groundAlignGroup.add(this.chassisGroup);

    this.bodyGroup = null;
    this.bodyMaterial = null;
    this.brakeLightMaterial = null;
    this.fanRotor = null;

    this.wheels = {};
    for (const key of WHEEL_KEYS) {
      const pivot = new THREE.Group();
      const camberGroup = new THREE.Group();
      const spinGroup = new THREE.Group();
      pivot.add(camberGroup);
      camberGroup.add(spinGroup);
      this.groundAlignGroup.add(pivot);
      this.wheels[key] = { pivot, camberGroup, spinGroup, stationaryObj: null, spinObj: null };
    }

    this._builtCategoryId = null;
    this._builtWheelId = null;
    this._builtTireId = null;
    this.visualSpec = getVehicleVisualSpec(initialSetup.categoryId);
    this._prevVis = null;
    this._currVis = null;
    this._lastBrakeInput = 0;

    this.scene.add(this.root);
    this._setupSonicBoomEffects();
    this.applySetup(initialSetup);
    this.reset();
  }

  _setupSonicBoomEffects() {
    // Prandtl-Glauert transonic condensation vapor cone + supersonic Mach shockwave burst ring
    this.sonicGroup = new THREE.Group();
    this.sonicGroup.visible = false;

    const outerConeGeo = new THREE.ConeGeometry(3.4, 6.2, 36, 1, true);
    outerConeGeo.rotateX(Math.PI / 2); // Tip points toward +Z (car forward)
    this.vaporOuterMat = new THREE.MeshBasicMaterial({
      color: 0xeef8ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.vaporOuterCone = new THREE.Mesh(outerConeGeo, this.vaporOuterMat);
    this.vaporOuterCone.position.set(0, 0.72, -1.6);
    this.sonicGroup.add(this.vaporOuterCone);

    const innerConeGeo = new THREE.ConeGeometry(2.3, 4.4, 32, 1, true);
    innerConeGeo.rotateX(Math.PI / 2);
    this.vaporInnerMat = new THREE.MeshBasicMaterial({
      color: 0xbfe9ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.vaporInnerCone = new THREE.Mesh(innerConeGeo, this.vaporInnerMat);
    this.vaporInnerCone.position.set(0, 0.72, -1.1);
    this.sonicGroup.add(this.vaporInnerCone);

    // Expanding shockwave burst ring triggered right at Mach 1.0 crossing
    const ringGeo = new THREE.TorusGeometry(1.6, 0.12, 12, 48);
    this.shockRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.shockRing = new THREE.Mesh(ringGeo, this.shockRingMat);
    this.shockRing.position.set(0, 0.72, 0.2);
    this.sonicGroup.add(this.shockRing);

    this._shockBurstTimer = 0;
    this.chassisGroup.add(this.sonicGroup);
  }

  triggerSonicBoom() {
    this._shockBurstTimer = 0.55;
  }

  updateSonicBoomVisual(dt, mach = 0) {
    if (!this.sonicGroup) return;

    // 1. Expanding shockwave burst ring on Mach 1.0 break
    if (this._shockBurstTimer > 0) {
      this._shockBurstTimer = Math.max(0, this._shockBurstTimer - dt);
      const p = 1 - this._shockBurstTimer / 0.55; // 0 -> 1
      this.shockRing.visible = true;
      const sc = 0.8 + p * 4.8;
      this.shockRing.scale.set(sc, sc, 1 + p * 0.8);
      this.shockRing.position.z = 0.4 - p * 5.2;
      this.shockRingMat.opacity = Math.max(0, (1 - p) * (1 - p) * 0.85);
    } else {
      this.shockRing.visible = false;
      this.shockRingMat.opacity = 0;
    }

    // 2. Transonic Prandtl-Glauert vapor cone (peaks intensely around Mach 0.97..1.05) + subtle supersonic Mach cone (Mach > 1.05)
    const transonicBell = mach > 0.90 && mach < 1.16
      ? Math.exp(-Math.pow((mach - 1.005) / 0.055, 2))
      : 0;
    const supersonicSustained = mach >= 1.02 ? Math.min(1, (mach - 1.0) * 1.4) * 0.22 : 0;
    const coneIntensity = Math.max(transonicBell * 0.58, supersonicSustained);

    if (coneIntensity > 0.008) {
      // Narrow cone angle physically with higher Mach number: sin(mu) = 1 / Mach
      const machClamped = Math.max(1.0, mach);
      const radScale = Math.max(0.45, Math.min(1.15, 1.05 / Math.sqrt(machClamped)));
      const lenScale = 0.85 + Math.min(1.2, (machClamped - 1.0) * 0.9);
      this.vaporOuterCone.visible = true;
      this.vaporInnerCone.visible = true;
      this.vaporOuterCone.scale.set(radScale, radScale, lenScale);
      this.vaporInnerCone.scale.set(radScale * 0.9, radScale * 0.9, lenScale * 0.95);
      this.vaporOuterMat.opacity = coneIntensity;
      this.vaporInnerMat.opacity = coneIntensity * 0.72;
    } else {
      this.vaporOuterCone.visible = false;
      this.vaporInnerCone.visible = false;
      this.vaporOuterMat.opacity = 0;
      this.vaporInnerMat.opacity = 0;
    }

    this.sonicGroup.visible = this._shockBurstTimer > 0 || coneIntensity > 0.008;
  }

  _cloneVisualState(vis) {
    return {
      x: vis.position.x,
      y: vis.position.y,
      z: vis.position.z,
      heading: vis.heading,
      heave: vis.heave,
      groundPitch: vis.groundPitch,
      groundRoll: vis.groundRoll,
      suspPitch: vis.suspPitch,
      suspRoll: vis.suspRoll,
      steerAngle: vis.steerAngle,
      wheelCompressions: { ...vis.wheelCompressions },
      wheelSpinAngle: { ...vis.wheelSpinAngle },
    };
  }

  _snapInterpolationState() {
    const snap = this._cloneVisualState(this.physics.getVisualState());
    this._prevVis = snap;
    this._currVis = this._cloneVisualState(this.physics.getVisualState());
  }

  _rebuildBody(categoryId, bodyColor) {
    if (this.bodyGroup) {
      this.chassisGroup.remove(this.bodyGroup);
      disposeObject3D(this.bodyGroup);
    }
    const built = buildVehicleBody(categoryId, bodyColor);
    this.bodyGroup = built.group;
    this.bodyMaterial = built.bodyMaterial;
    this.brakeLightMaterial = built.brakeLightMaterial;
    this.fanRotor = built.fanRotor || null;
    this.chassisGroup.add(this.bodyGroup);
    this._builtCategoryId = categoryId;
  }

  _rebuildWheels(categoryId, wheelId, tireId) {
    const spec = getVehicleVisualSpec(categoryId);
    this.visualSpec = spec;
    this.physics.wheelRadius = spec.wheelRadius;

    for (const key of WHEEL_KEYS) {
      const w = this.wheels[key];
      if (w.stationaryObj) {
        w.camberGroup.remove(w.stationaryObj);
        disposeObject3D(w.stationaryObj);
      }
      if (w.spinObj) {
        w.spinGroup.remove(w.spinObj);
        disposeObject3D(w.spinObj);
      }

      const isFront = key === 'FL' || key === 'FR';
      const side = key === 'FL' || key === 'RL' ? 1 : -1;
      const width = isFront ? spec.frontTireWidth : spec.rearTireWidth;

      const { stationaryGroup, spinGroup } = createWheelAssembly({
        wheelId,
        radius: spec.wheelRadius,
        width,
        side,
        tireId,
      });

      w.camberGroup.add(stationaryGroup);
      w.spinGroup.add(spinGroup);
      w.stationaryObj = stationaryGroup;
      w.spinObj = spinGroup;
    }

    this._builtWheelId = wheelId;
    this._builtTireId = tireId;
  }

  setSurfaceSampler(samplerFn) {
    this.physics.setSurfaceSampler(samplerFn);
  }

  applySetup(setup) {
    this.setup = setup;
    this.physics.applySetup(setup);

    const categoryChanged = setup.categoryId !== this._builtCategoryId;
    const wheelChanged = setup.wheelId !== this._builtWheelId;
    const tireChanged = setup.tireId !== this._builtTireId;

    if (categoryChanged) {
      this._rebuildBody(setup.categoryId, setup.bodyColor);
    } else if (this.bodyMaterial) {
      this.bodyMaterial.color.set(setup.bodyColor);
    }

    if (categoryChanged || wheelChanged || tireChanged) {
      this._rebuildWheels(setup.categoryId, setup.wheelId, setup.tireId);
    }

    this._snapInterpolationState();
    this._syncVisuals(0);
  }

  applyWeather(weather) {
    this.physics.applyWeather(weather);
  }

  reset(spawnPos = { x: 0, y: 0, z: 0 }, spawnHeading = 0, spawnTrackHint = null) {
    this.physics.reset(spawnPos, spawnHeading, spawnTrackHint);
    this._snapInterpolationState();
    this._syncVisuals(0);
  }

  servicePitTires() {
    this.physics.tires.reset();
    this.physics.refuel();
  }

  shiftUp() {
    if (this.setup.transmissionType === 'CVT') {
      if (this.physics.engine.gear < 1) return this.physics.shiftUp();
      return false;
    }
    if (this.setup.shiftMode === 'MT' || this.physics.engine.gear <= 0) {
      return this.physics.shiftUp();
    }
    return false;
  }

  shiftDown() {
    if (this.setup.transmissionType === 'CVT') {
      if (Math.abs(this.physics.localVz) < 1.5 && this.physics.engine.gear >= 0) {
        return this.physics.shiftDown();
      }
      return false;
    }
    if (this.setup.shiftMode === 'MT' || (Math.abs(this.physics.localVz) < 1.5 && this.physics.engine.gear <= 1)) {
      return this.physics.shiftDown();
    }
    return false;
  }

  update(dt, input) {
    this._prevVis = this._currVis || this._cloneVisualState(this.physics.getVisualState());
    const telemetry = this.physics.update(dt, input);
    this._currVis = this._cloneVisualState(this.physics.getVisualState());
    this._lastBrakeInput = input.brake;
    this._syncVisuals(input.brake, dt);
    return telemetry;
  }

  stepFixed(input, substeps = 2) {
    this._prevVis = this._currVis || this._cloneVisualState(this.physics.getVisualState());
    const telemetry = this.physics.stepFixed(input, substeps);
    this._currVis = this._cloneVisualState(this.physics.getVisualState());
    this._lastBrakeInput = input.brake;
    return telemetry;
  }

  /**
   * Renders smoothly interpolated vehicle visuals between the previous and current 60Hz fixed physics ticks.
   * Eliminates stroboscopic double-vision / judder on 60Hz/120Hz/144Hz monitors and slow-mo replays!
   */
  renderInterpolated(alpha, dt = 0) {
    const t = Math.max(0, Math.min(1, alpha));
    const a = this._prevVis;
    const b = this._currVis;
    if (!a || !b) {
      this._syncVisuals(this._lastBrakeInput, dt);
      return;
    }

    // Shortest-path angular interpolation for heading across ±PI wrap
    let dH = b.heading - a.heading;
    while (dH > Math.PI) dH -= Math.PI * 2;
    while (dH < -Math.PI) dH += Math.PI * 2;

    const lerp = (u, v) => u + (v - u) * t;
    const interp = {
      position: { x: lerp(a.x, b.x), y: lerp(a.y, b.y), z: lerp(a.z, b.z) },
      heading: a.heading + dH * t,
      heave: lerp(a.heave, b.heave),
      groundPitch: lerp(a.groundPitch, b.groundPitch),
      groundRoll: lerp(a.groundRoll, b.groundRoll),
      suspPitch: lerp(a.suspPitch, b.suspPitch),
      suspRoll: lerp(a.suspRoll, b.suspRoll),
      steerAngle: lerp(a.steerAngle, b.steerAngle),
      wheelCompressions: {
        FL: lerp(a.wheelCompressions.FL, b.wheelCompressions.FL),
        FR: lerp(a.wheelCompressions.FR, b.wheelCompressions.FR),
        RL: lerp(a.wheelCompressions.RL, b.wheelCompressions.RL),
        RR: lerp(a.wheelCompressions.RR, b.wheelCompressions.RR),
      },
      wheelSpinAngle: {
        FL: lerp(a.wheelSpinAngle.FL, b.wheelSpinAngle.FL),
        FR: lerp(a.wheelSpinAngle.FR, b.wheelSpinAngle.FR),
        RL: lerp(a.wheelSpinAngle.RL, b.wheelSpinAngle.RL),
        RR: lerp(a.wheelSpinAngle.RR, b.wheelSpinAngle.RR),
      },
    };

    this._syncVisuals(this._lastBrakeInput, dt, interp);
  }

  _syncVisuals(brakeInput, dt = 0, visOverride = null) {
    const vis = visOverride || this.physics.getVisualState();
    const cat = getCategoryById(this.setup.categoryId);

    // World placement & yaw
    this.root.position.set(vis.position.x, vis.position.y, vis.position.z);
    this.root.rotation.set(0, vis.heading, 0);

    // Track slope & banked oval alignment applied to both chassis and all 4 wheels
    this.groundAlignGroup.rotation.x = vis.groundPitch;
    this.groundAlignGroup.rotation.z = vis.groundRoll;

    // Sprung chassis heave, pitch (nose dive on braking), and roll (lean outward in turns)
    this.chassisGroup.position.y = vis.heave;
    this.chassisGroup.rotation.x = vis.suspPitch;
    this.chassisGroup.rotation.z = vis.suspRoll;

    // Active rear suction fan turbine animation (Red Bull X2014 Fan Car)
    if (this.fanRotor && dt > 0) {
      const rpmRatio = Math.max(0, Math.min(1, this.physics.engine.rpm / Math.max(1000, this.setup.revLimit || 15000)));
      this.fanRotor.rotation.z += dt * (10 + rpmRatio * 46);
    }

    // Brake light glow
    if (this.brakeLightMaterial) {
      this.brakeLightMaterial.emissiveIntensity = brakeInput > 0.05 ? 3.2 : 0.7;
    }

    // 4-wheel alignment (toe, camber), steering, suspension stroke, and rotation
    const fCamberRad = THREE.MathUtils.degToRad(this.setup.frontCamberDeg);
    const rCamberRad = THREE.MathUtils.degToRad(this.setup.rearCamberDeg);
    const fToeRad = THREE.MathUtils.degToRad(this.setup.frontToeDeg);
    const rToeRad = THREE.MathUtils.degToRad(this.setup.rearToeDeg);

    const halfWheelbase = cat.wheelbase * 0.5;
    const halfTrack = cat.trackWidth * 0.5;
    const baseWheelY = this.visualSpec.wheelRadius;

    for (const key of WHEEL_KEYS) {
      const wMesh = this.wheels[key];
      const isFront = key === 'FL' || key === 'FR';
      const side = key === 'FL' || key === 'RL' ? 1 : -1;
      const comp = vis.wheelCompressions[key];

      // Visually center wheels symmetrically inside the body's wheel arches regardless of engine layout CG shift
      const wx = side * halfTrack;
      const wz = isFront ? halfWheelbase : -halfWheelbase;
      wMesh.pivot.position.set(wx, baseWheelY + comp, wz);

      // Steer + Toe angle
      const toeRad = isFront ? fToeRad : rToeRad;
      wMesh.pivot.rotation.y = (isFront ? vis.steerAngle : 0) - side * toeRad;

      // Camber angle (negative leans top inward toward centerline X=0)
      const camberRad = isFront ? fCamberRad : rCamberRad;
      wMesh.camberGroup.rotation.z = -camberRad * side;

      // Live wheel spin angle from physics angular velocity
      wMesh.spinGroup.rotation.x = vis.wheelSpinAngle[key];
    }
  }
}
