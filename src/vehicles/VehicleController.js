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
    this.applySetup(initialSetup);
    this.reset();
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
