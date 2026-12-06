import * as THREE from 'three';
import { buildCircuitSceneGroup } from '../circuits/CircuitBuilder.js';

const DRIVING_CAMERA_MODES = [
  { id: 'chase', name: 'CHASE' },
  { id: 'hood', name: 'HOOD' },
  { id: 'bumper', name: 'BUMPER' },
];

const REPLAY_CAMERA_MODES = [
  { id: 'replay_tv', name: 'TV REPLAY' },
  { id: 'replay_follow', name: 'REPLAY CHASE' },
  { id: 'chase', name: 'CHASE' },
  { id: 'hood', name: 'HOOD' },
  { id: 'bumper', name: 'BUMPER' },
];

export class SceneManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x5288d4);
    this.scene.fog = new THREE.FogExp2(0x8cb8eb, 0.0007);

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.15, 2500);
    this.cameraModeIndex = 0;
    this.replayCameraEnabled = false;
    this._savedDrivingCamIdx = 0;
    this.cameraLookTarget = new THREE.Vector3();
    this.cameraCurrentPos = new THREE.Vector3(0, 4, -9);
    this.orbitAngle = 0;

    // Trackside GT Broadcast TV Camera state (approach -> brief parallel rail glide -> receding hold)
    this.trackSamples = null;
    this.trackSegLenM = 6.5;
    this.tvCamPos = new THREE.Vector3();
    this.tvCamActive = false;
    this.tvCamAnchorIdx = -1;
    this.tvCamShotCounter = 0;
    this.tvCamAge = 0;
    this.tvCamSide = 1;
    this.tvCamHeight = 5.0;
    this.tvCamLatExtra = 10.0;
    this.tvRailIdxFloat = 0;
    this.tvRailTraveledM = 0;
    this.tvRailMaxM = 48;
    this.tvRailSpeed = 0;
    this.replayFollowPhase = 0;

    // 3D spatial audio listener tracking (camera velocity & cut detection for clean Doppler shift)
    this._prevCamPos = new THREE.Vector3();
    this._camVelocity = new THREE.Vector3();
    this._camForward = new THREE.Vector3(0, 0, -1);
    this._camUp = new THREE.Vector3(0, 1, 0);
    this._cameraDidCut = true;

    this.rainParticles = null;
    this.rainActive = false;

    this._setupLights();
    this.environmentGroup = new THREE.Group();
    this.scene.add(this.environmentGroup);
    this._setupRainSystem();

    this._onResize = this._onResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  _setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0xcfe4ff, 0x2b323d, 0.75);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e4, 2.2);
    this.sunLight.position.set(80, 140, 60);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 420;
    const d = 110;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  loadCircuit(trackData, circuitMeta) {
    // Dispose previous circuit meshes/materials/textures cleanly
    if (this.environmentGroup) {
      this.environmentGroup.traverse((child) => {
        if (child.isMesh) {
          if (child.geometry) child.geometry.dispose();
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            if (!m) return;
            if (m.map) m.map.dispose();
            m.dispose();
          });
        }
      });
      this.scene.remove(this.environmentGroup);
    }

    this.trackSamples = trackData?.samples || null;
    if (this.trackSamples && this.trackSamples.length > 2) {
      const s0 = this.trackSamples[0];
      const s1 = this.trackSamples[1];
      this.trackSegLenM = Math.max(1.5, Math.hypot(s1.x - s0.x, s1.z - s0.z));
    } else {
      this.trackSegLenM = 6.5;
    }
    this.tvCamActive = false;
    this.tvCamAnchorIdx = -1;
    this.environmentGroup = buildCircuitSceneGroup(trackData, circuitMeta);
    this.scene.add(this.environmentGroup);
  }

  _setupRainSystem() {
    const count = 1800;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 90;
      positions[i * 3 + 1] = Math.random() * 35;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xcbe2ff,
      size: 0.16,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.rainParticles = new THREE.Points(geo, mat);
    this.rainParticles.visible = false;
    this.scene.add(this.rainParticles);
  }

  applyWeather(weather) {
    this.scene.background = new THREE.Color(weather.skyBottom);
    this.scene.fog = new THREE.FogExp2(weather.skyBottom, weather.fogDensity);
    this.hemiLight.intensity = weather.ambient;
    this.sunLight.intensity = weather.wetness > 0.3 ? 1.1 : 2.2;
    this.rainActive = weather.wetness >= 0.4;
    if (this.rainParticles) {
      this.rainParticles.visible = this.rainActive;
    }
  }

  _getActiveCameraModes() {
    return this.replayCameraEnabled ? REPLAY_CAMERA_MODES : DRIVING_CAMERA_MODES;
  }

  setReplayCameraMode(enabled) {
    const next = Boolean(enabled);
    if (next === this.replayCameraEnabled) return this.getCameraMode();
    if (next) {
      this._savedDrivingCamIdx = this.cameraModeIndex;
      this.replayCameraEnabled = true;
      this.cameraModeIndex = 0; // Start replay on cinematic TV REPLAY broadcast camera!
      this.tvCamActive = false;
      this.tvCamAnchorIdx = -1;
      this.replayFollowPhase = 0;
    } else {
      this.replayCameraEnabled = false;
      this.cameraModeIndex = this._savedDrivingCamIdx % DRIVING_CAMERA_MODES.length;
      this.tvCamActive = false;
    }
    return this.getCameraMode();
  }

  cycleCameraMode() {
    const modes = this._getActiveCameraModes();
    this.cameraModeIndex = (this.cameraModeIndex + 1) % modes.length;
    this.tvCamActive = false;
    this._cameraDidCut = true;
    return modes[this.cameraModeIndex];
  }

  getCameraMode() {
    const modes = this._getActiveCameraModes();
    return modes[this.cameraModeIndex % modes.length];
  }

  updateCamera(dt, targetObject, mode = 'driving', speedKmh = 0, visualSpec = null) {
    if (!targetObject) return;

    const carPos = targetObject.position;
    const chaseDist = visualSpec?.chaseDist ?? 6.1;
    const chaseHeight = visualSpec?.chaseHeight ?? 2.2;
    const hoodCam = visualSpec?.hoodCam ?? [0, 1.22, 0.4];
    const bumperCam = visualSpec?.bumperCam ?? [0, 0.78, 2.2];

    // Keep shadow camera centered around the car
    this.sunLight.position.set(carPos.x + 60, carPos.y + 110, carPos.z + 45);
    this.sunLight.target.position.copy(carPos);

    if (this.rainActive && this.rainParticles) {
      this.rainParticles.position.set(carPos.x, carPos.y, carPos.z);
      const posAttr = this.rainParticles.geometry.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) - dt * 28;
        if (y < 0) y = 35;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
    }

    if (mode === 'showcase') {
      this.orbitAngle += dt * 0.24;
      const radius = chaseDist * 0.96;
      this.camera.position.set(
        carPos.x + Math.sin(this.orbitAngle) * radius,
        carPos.y + chaseHeight * 0.92,
        carPos.z + Math.cos(this.orbitAngle) * radius
      );
      this.camera.lookAt(carPos.x, carPos.y + 0.68, carPos.z);
      this.camera.fov = 48;
      this.camera.updateProjectionMatrix();
      return;
    }

    const modes = this._getActiveCameraModes();
    const camMode = modes[this.cameraModeIndex % modes.length].id;
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(targetObject.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(targetObject.quaternion);
    const left = new THREE.Vector3(1, 0, 0).applyQuaternion(targetObject.quaternion);

    if (camMode === 'replay_tv') {
      this._updateReplayTvCamera(dt, carPos, forward, speedKmh);
      return;
    }

    if (camMode === 'replay_follow') {
      // Cinematic Gran Turismo third-person sweeping replay follow camera (lower heroic crane angle + subtle orbit drift)
      this.replayFollowPhase += dt * 0.36;
      const swing = Math.sin(this.replayFollowPhase) * 0.55;
      const dist = chaseDist * (1.28 + 0.14 * Math.cos(this.replayFollowPhase * 0.7));
      const height = chaseHeight * (0.82 + 0.25 * Math.sin(this.replayFollowPhase * 0.5));
      const desiredPos = carPos
        .clone()
        .addScaledVector(forward, -dist * Math.cos(swing))
        .addScaledVector(left, dist * Math.sin(swing))
        .addScaledVector(up, height);
      this.cameraCurrentPos.lerp(desiredPos, Math.min(1, dt * 4.2));
      this.camera.position.copy(this.cameraCurrentPos);

      const desiredLook = carPos.clone().addScaledVector(forward, 2.2).addScaledVector(up, 0.72);
      this.cameraLookTarget.lerp(desiredLook, Math.min(1, dt * 11));
      this.camera.lookAt(this.cameraLookTarget);

      const targetFov = Math.min(62, 46 + speedKmh * 0.032);
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 4.5);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Subtle speed-based FOV sensation
    const targetFov = camMode === 'chase'
      ? Math.min(76, 58 + speedKmh * 0.055)
      : Math.min(78, 62 + speedKmh * 0.05);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();

    if (camMode === 'chase') {
      const desiredPos = carPos
        .clone()
        .addScaledVector(forward, -chaseDist)
        .addScaledVector(up, chaseHeight);
      this.cameraCurrentPos.lerp(desiredPos, Math.min(1, dt * 9.5));
      this.camera.position.copy(this.cameraCurrentPos);

      const desiredLook = carPos.clone().addScaledVector(forward, 5.5).addScaledVector(up, 0.85);
      this.cameraLookTarget.lerp(desiredLook, Math.min(1, dt * 14));
      this.camera.lookAt(this.cameraLookTarget);
    } else if (camMode === 'hood') {
      const hoodPos = carPos
        .clone()
        .addScaledVector(left, hoodCam[0])
        .addScaledVector(up, hoodCam[1])
        .addScaledVector(forward, hoodCam[2]);
      this.camera.position.copy(hoodPos);
      this.camera.lookAt(carPos.clone().addScaledVector(forward, 26).addScaledVector(up, hoodCam[1] - 0.12));
    } else {
      const bumperPos = carPos
        .clone()
        .addScaledVector(left, bumperCam[0])
        .addScaledVector(up, bumperCam[1])
        .addScaledVector(forward, bumperCam[2]);
      this.camera.position.copy(bumperPos);
      this.camera.lookAt(carPos.clone().addScaledVector(forward, 28).addScaledVector(up, bumperCam[1] - 0.02));
    }
  }

  _sampleTvRailPosition(idxFloat, sideSign, latExtra, camHeight, outVec) {
    const samples = this.trackSamples;
    const N = samples.length;
    const wrapped = ((idxFloat % N) + N) % N;
    const i0 = Math.floor(wrapped);
    const i1 = (i0 + 1) % N;
    const frac = wrapped - i0;
    const a = samples[i0];
    const b = samples[i1];

    const sx = a.x + (b.x - a.x) * frac;
    const sy = a.y + (b.y - a.y) * frac;
    const sz = a.z + (b.z - a.z) * frac;
    const lx = a.lx + (b.lx - a.lx) * frac;
    const lz = a.lz + (b.lz - a.lz) * frac;
    const lLen = Math.hypot(lx, lz) || 1;
    const ulx = lx / lLen;
    const ulz = lz / lLen;
    const hw = ((a.width || 12) + ((b.width || 12) - (a.width || 12)) * frac) * 0.5;
    const bankRad = (a.bankRad || 0) + ((b.bankRad || 0) - (a.bankRad || 0)) * frac;

    const latOff = (hw + latExtra) * sideSign;
    const bankLift = -Math.max(-(hw + 2), Math.min(hw + 2, latOff)) * Math.tan(bankRad);
    outVec.set(
      sx + ulx * latOff,
      Math.max(sy + bankLift, sy) + camHeight,
      sz + ulz * latOff
    );
  }

  _updateReplayTvCamera(dt, carPos, forward, speedKmh = 0) {
    const samples = this.trackSamples;
    const distToCam = this.tvCamActive ? this.tvCamPos.distanceTo(carPos) : Infinity;
    const toCar = carPos.clone().sub(this.tvCamPos);
    const passedCamDist = toCar.dot(forward);

    // Hold each TV camera much longer: wait for car to approach, glide alongside on a rail,
    // then keep tracking with telephoto zoom until the car pulls far away down the circuit!
    const teleported = distToCam > 270;
    const pulledFarAway =
      this.tvCamAge > 2.2 &&
      (passedCamDist > 135 || (passedCamDist > 75 && distToCam > 195));
    const needCut = !this.tvCamActive || teleported || pulledFarAway;

    if (needCut) {
      this.tvCamShotCounter += 1;
      this.tvCamSide = this.tvCamShotCounter % 2 === 0 ? 1 : -1;
      const shotKind = this.tvCamShotCounter % 3; // 0: low curb hero, 1: elevated corner jib, 2: sweeping high crane
      this.tvCamHeight = shotKind === 0 ? 2.4 : shotKind === 1 ? 6.4 : 11.8;
      this.tvCamLatExtra = shotKind === 0 ? 6.0 : shotKind === 1 ? 11.5 : 17.5;
      this.tvRailMaxM = shotKind === 2 ? 62 : 46;
      this.tvRailTraveledM = 0;
      this.tvRailSpeed = 0;
      this.tvCamAge = 0;

      // Place next camera 105–165m ahead depending on car speed so approach + parallel + departure feel unhurried
      const aheadDistM = Math.max(100, Math.min(165, 100 + speedKmh * 0.20));

      if (samples && samples.length > 20) {
        let bestIdx = 0;
        let bestD2 = Infinity;
        const N = samples.length;
        for (let i = 0; i < N; i += 2) {
          const s = samples[i];
          const d2 = (carPos.x - s.x) ** 2 + (carPos.z - s.z) ** 2 + (carPos.y - s.y) ** 2 * 9;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = i;
          }
        }
        const aheadSteps = Math.max(12, Math.round(aheadDistM / this.trackSegLenM));
        const anchorIdx = (bestIdx + aheadSteps) % N;
        this.tvCamAnchorIdx = anchorIdx;
        this.tvRailIdxFloat = anchorIdx;
        this._sampleTvRailPosition(
          this.tvRailIdxFloat,
          this.tvCamSide,
          this.tvCamLatExtra,
          this.tvCamHeight,
          this.tvCamPos
        );
      } else {
        const right = new THREE.Vector3(-forward.z, 0, forward.x).normalize();
        this.tvCamPos
          .copy(carPos)
          .addScaledVector(forward, aheadDistM)
          .addScaledVector(right, (6 + this.tvCamLatExtra) * this.tvCamSide)
          .add(new THREE.Vector3(0, this.tvCamHeight, 0));
      }

      this.tvCamActive = true;
      this._cameraDidCut = true;
      this.camera.position.copy(this.tvCamPos);
      this.cameraLookTarget.copy(carPos).add(new THREE.Vector3(0, 0.85, 0));
    } else {
      this.tvCamAge += dt;

      // Brief smooth parallel rail-tracking glide when the car comes alongside (-28m .. rail end),
      // then decelerate smoothly to a halt while holding the departing car in telephoto view!
      const carSpeedMs = Math.max(0, speedKmh / 3.6);
      let targetRailSpeed = 0;
      if (passedCamDist >= -28 && this.tvRailTraveledM < this.tvRailMaxM && carSpeedMs > 6) {
        const remainFrac = Math.max(0, Math.min(1, (this.tvRailMaxM - this.tvRailTraveledM) / 14));
        const entryFrac = Math.max(0, Math.min(1, (passedCamDist + 28) / 22));
        // Glide at ~52% of car speed: noticeably runs alongside, yet lets the car overtake cleanly with rich Doppler!
        targetRailSpeed = Math.min(54, carSpeedMs * 0.52) * entryFrac * remainFrac;
      }

      this.tvRailSpeed += (targetRailSpeed - this.tvRailSpeed) * Math.min(1, dt * 4.5);
      const stepM = this.tvRailSpeed * dt;
      if (stepM > 0.001) {
        this.tvRailTraveledM += stepM;
        if (samples && samples.length > 20) {
          this.tvRailIdxFloat += stepM / this.trackSegLenM;
          this._sampleTvRailPosition(
            this.tvRailIdxFloat,
            this.tvCamSide,
            this.tvCamLatExtra,
            this.tvCamHeight,
            this.tvCamPos
          );
        } else {
          this.tvCamPos.addScaledVector(forward, stepM);
        }
      }
    }

    this.camera.position.copy(this.tvCamPos);
    const desiredLook = carPos.clone().add(new THREE.Vector3(0, 0.85, 0));
    this.cameraLookTarget.lerp(desiredLook, Math.min(1, dt * 16));
    this.camera.lookAt(this.cameraLookTarget);

    // Dynamic broadcast telephoto zoom (wide ~52° during close parallel pass, smooth ~20° telephoto as car recedes!)
    const liveDist = this.camera.position.distanceTo(carPos);
    const targetFov = Math.max(20, Math.min(52, 54 - (liveDist - 16) * 0.24));
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();
  }

  snapCameraToTarget(targetObject) {
    if (!targetObject) return;
    this.tvCamActive = false;
    this._cameraDidCut = true;
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(targetObject.quaternion);
    this.cameraCurrentPos.copy(targetObject.position).addScaledVector(forward, -6.1).add(new THREE.Vector3(0, 2.25, 0));
    this.cameraLookTarget.copy(targetObject.position).addScaledVector(forward, 5.5);
    this.camera.position.copy(this.cameraCurrentPos);
    this.camera.lookAt(this.cameraLookTarget);
    this._prevCamPos.copy(this.camera.position);
    this._camVelocity.set(0, 0, 0);
  }

  /**
   * Computes current 3D AudioListener pose & world velocity of the active camera for 3D spatialization + Doppler effect.
   */
  getCameraAudioFrame(dt) {
    this.camera.updateMatrixWorld();
    const pos = this.camera.position;
    this._camForward.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this._camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();

    const jumped = pos.distanceToSquared(this._prevCamPos) > 16 * 16;
    const didCut = this._cameraDidCut || jumped;
    if (didCut || dt <= 0.0001) {
      this._camVelocity.set(0, 0, 0);
    } else {
      this._camVelocity.subVectors(pos, this._prevCamPos).divideScalar(dt);
      // Clamp extreme spikes during lag frames
      const spd = this._camVelocity.length();
      if (spd > 180) this._camVelocity.multiplyScalar(180 / spd);
    }
    this._prevCamPos.copy(pos);
    this._cameraDidCut = false;

    return {
      position: { x: pos.x, y: pos.y, z: pos.z },
      forward: { x: this._camForward.x, y: this._camForward.y, z: this._camForward.z },
      up: { x: this._camUp.x, y: this._camUp.y, z: this._camUp.z },
      velocity: { x: this._camVelocity.x, y: this._camVelocity.y, z: this._camVelocity.z },
      didCut,
    };
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  _onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}
