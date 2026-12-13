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

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.15, 6500);
    this._sonicFovPulse = 0;
    this.cameraModeIndex = 0;
    this.replayCameraEnabled = false;
    this._savedDrivingCamIdx = 0;
    this.cameraLookTarget = new THREE.Vector3();
    this.cameraCurrentPos = new THREE.Vector3(0, 4, -9);
    this.orbitAngle = 0;

    // Trackside & Dynamic Cinematic TV Camera state
    this.trackSamples = null;
    this.trackSegLenM = 6.5;
    this.tvCamPos = new THREE.Vector3();
    this.tvCamActive = false;
    this.tvCamAnchorIdx = -1;
    this.tvCamShotCounter = 0;
    this.tvCamShotType = 'fixed_curb_pass';
    this.tvCamAge = 0;
    this.tvCamDuration = 4.5;
    this.tvCamSide = 1;
    this.tvCamHeight = 5.0;
    this.tvCamLatExtra = 10.0;
    this.tvRailIdxFloat = 0;
    this.tvRailTraveledM = 0;
    this.tvRailMaxM = 48;
    this.tvRailSpeed = 0;
    this.tvFixedLookTarget = new THREE.Vector3();
    this.tvAnchorForward = new THREE.Vector3(0, 0, 1);
    this.tvPassedTime = -1;
    this.tvChaseForward = new THREE.Vector3(0, 0, 1);
    this.tvChaseUp = new THREE.Vector3(0, 1, 0);
    this.tvChasePos = new THREE.Vector3();
    this.tvShakeTime = 0;
    this.tvObstacleScale = 1;
    this.tvOccludedTimer = 0;
    this.tvOcclusionCheckAccum = 0;
    this.tvSmoothExtraLift = 0;
    this.sampleTerrainY = null;
    this.cameraObstacleMeshes = [];
    this.tvRaycaster = new THREE.Raycaster();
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

    // Cache terrain height sampler & solid trackside obstacle meshes for smooth ground clearance & zero-clipping TV cams
    this.environmentGroup.updateMatrixWorld(true);
    this.sampleTerrainY = this.environmentGroup.userData?.sampleTerrainY || null;
    this.cameraObstacleMeshes = [];
    const isExcluded = (obj) => {
      let cur = obj;
      while (cur && cur !== this.environmentGroup) {
        if (cur.userData?.isTerrain || cur.userData?.isRoadSurface) return true;
        cur = cur.parent;
      }
      return false;
    };
    this.environmentGroup.traverse((child) => {
      if (child.isMesh && !isExcluded(child)) {
        this.cameraObstacleMeshes.push(child);
      }
    });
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

  triggerSonicBoomPulse() {
    this._sonicFovPulse = 1.0;
  }

  updateCamera(dt, targetObject, mode = 'driving', speedKmh = 0, visualSpec = null) {
    if (!targetObject) return;
    if (this._sonicFovPulse > 0) {
      this._sonicFovPulse = Math.max(0, this._sonicFovPulse - dt * 2.8);
    }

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
      this.camera.up.set(0, 1, 0);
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
      this._updateReplayTvCamera(dt, carPos, forward, up, left, speedKmh);
      return;
    }

    // Ensure upright camera orientation for all non-TV camera modes
    this.camera.up.set(0, 1, 0);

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

    // Subtle speed-based FOV sensation + crisp Sonic Boom shockwave FOV pulse
    const sonicBonus = this._sonicFovPulse * this._sonicFovPulse * 11;
    const targetFov = (camMode === 'chase'
      ? Math.min(82, 58 + speedKmh * 0.045)
      : Math.min(84, 62 + speedKmh * 0.04)) + sonicBonus;
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * (this._sonicFovPulse > 0 ? 18 : 6));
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

  _findNearestTrackSampleIdx(pos) {
    const samples = this.trackSamples;
    if (!samples || samples.length < 4) return -1;
    let bestIdx = 0;
    let bestD2 = Infinity;
    const N = samples.length;
    for (let i = 0; i < N; i += 2) {
      const s = samples[i];
      const d2 = (pos.x - s.x) ** 2 + (pos.z - s.z) ** 2 + (pos.y - s.y) ** 2 * 9;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  _sampleTvRailPosition(idxFloat, sideSign, latExtra, camHeight, outVec, outTan = null) {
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
    const px = sx + ulx * latOff;
    const pz = sz + ulz * latOff;
    let baseY = Math.max(sy + bankLift, sy);
    if (this.sampleTerrainY && !a.isBridge && !b.isBridge) {
      baseY = Math.max(baseY, this.sampleTerrainY(px, pz));
    }
    outVec.set(px, baseY + camHeight, pz);

    if (outTan) {
      const tx = (a.tx || 0) + ((b.tx || 0) - (a.tx || 0)) * frac;
      const ty = (a.ty || 0) + ((b.ty || 0) - (a.ty || 0)) * frac;
      const tz = (a.tz || 1) + ((b.tz || 1) - (a.tz || 1)) * frac;
      outTan.set(tx, ty, tz).normalize();
    }
  }

  _getMinSafeCameraY(worldPos, clearance = 0.55) {
    const samples = this.trackSamples;
    let minY = -Infinity;

    if (samples && samples.length >= 4) {
      const N = samples.length;
      const coarseIdx = this._findNearestTrackSampleIdx(worldPos);
      // Refine around coarseIdx to find the exact nearest sample
      let bestIdx = coarseIdx;
      let bestD2 = Infinity;
      for (let off = -3; off <= 3; off++) {
        const i = (coarseIdx + off + N) % N;
        const s = samples[i];
        const d2 = (worldPos.x - s.x) ** 2 + (worldPos.z - s.z) ** 2 + (worldPos.y - s.y) ** 2 * 9;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = i;
        }
      }

      // Project onto adjacent segments (prev->cur and cur->next) for C0-continuous road height (eliminates stair-step jitter!)
      const sPrev = samples[(bestIdx - 1 + N) % N];
      const sCur = samples[bestIdx];
      const sNext = samples[(bestIdx + 1) % N];

      const evalSeg = (a, b) => {
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const abLen2 = abx * abx + abz * abz;
        const t = abLen2 > 1e-6
          ? Math.max(0, Math.min(1, ((worldPos.x - a.x) * abx + (worldPos.z - a.z) * abz) / abLen2))
          : 0;
        const px = a.x + abx * t;
        const pz = a.z + abz * t;
        const py = a.y + (b.y - a.y) * t;
        const d2 = (worldPos.x - px) ** 2 + (worldPos.z - pz) ** 2;
        return { a, b, t, px, py, pz, d2 };
      };

      const seg0 = evalSeg(sPrev, sCur);
      const seg1 = evalSeg(sCur, sNext);
      const seg = seg0.d2 <= seg1.d2 ? seg0 : seg1;

      const lx = seg.a.lx + (seg.b.lx - seg.a.lx) * seg.t;
      const lz = seg.a.lz + (seg.b.lz - seg.a.lz) * seg.t;
      const lLen = Math.hypot(lx, lz) || 1;
      const hw = ((seg.a.width || 12) + ((seg.b.width || 12) - (seg.a.width || 12)) * seg.t) * 0.5;
      const bankRad = (seg.a.bankRad || 0) + ((seg.b.bankRad || 0) - (seg.a.bankRad || 0)) * seg.t;
      const lat = ((worldPos.x - seg.px) * lx + (worldPos.z - seg.pz) * lz) / lLen;
      const clampedLat = Math.max(-(hw + 3), Math.min(hw + 3, lat));
      const roadY = seg.py - clampedLat * Math.tan(bankRad);
      minY = Math.max(minY, roadY + clearance);

      // Also stay safely above surrounding continuous heightfield terrain (unless under a bridge deck)
      if (this.sampleTerrainY && !seg.a.isBridge && !seg.b.isBridge) {
        minY = Math.max(minY, this.sampleTerrainY(worldPos.x, worldPos.z) + clearance);
      }
    } else if (this.sampleTerrainY) {
      minY = this.sampleTerrainY(worldPos.x, worldPos.z) + clearance;
    }

    return minY > -Infinity ? minY : worldPos.y;
  }

  _raycastObstacle(fromPos, toPos) {
    if (!this.cameraObstacleMeshes || this.cameraObstacleMeshes.length === 0) return null;
    const dir = toPos.clone().sub(fromPos);
    const dist = dir.length();
    if (dist < 0.25) return null;
    dir.divideScalar(dist);
    this.tvRaycaster.set(fromPos, dir);
    this.tvRaycaster.near = 0.2;
    this.tvRaycaster.far = dist + 0.35;
    const hits = this.tvRaycaster.intersectObjects(this.cameraObstacleMeshes, false);
    if (hits.length > 0) {
      return hits[0].distance;
    }
    return null;
  }

  _placeClearTracksideCamera(anchorIdx, lookRef, baseSide, baseLatExtra, baseHeight, outPos, outTan = null) {
    const candidates = [
      { side: baseSide, latExtra: baseLatExtra, height: baseHeight },
      { side: -baseSide, latExtra: baseLatExtra, height: baseHeight },
      { side: baseSide, latExtra: Math.max(1.8, baseLatExtra - 1.2), height: baseHeight + 2.6 },
      { side: -baseSide, latExtra: Math.max(1.8, baseLatExtra - 1.2), height: baseHeight + 2.6 },
    ];
    const tmpPos = new THREE.Vector3();
    const tmpTan = outTan ? new THREE.Vector3() : null;

    for (const c of candidates) {
      this._sampleTvRailPosition(anchorIdx, c.side, c.latExtra, c.height, tmpPos, tmpTan);
      if (this._raycastObstacle(lookRef, tmpPos) === null) {
        this.tvCamSide = c.side;
        this.tvCamLatExtra = c.latExtra;
        this.tvCamHeight = c.height;
        outPos.copy(tmpPos);
        if (outTan && tmpTan) outTan.copy(tmpTan);
        return true;
      }
    }
    return false;
  }

  _applyChaseSafePos(carPos, up, rawPos, minClearance, dt, outPos) {
    const carFocus = carPos.clone().addScaledVector(up, 0.9);
    const offset = rawPos.clone().sub(carFocus);
    const totalDist = offset.length();

    // Prevent clipping into walls, gantry posts, barriers, or trees
    let targetScale = 1.0;
    if (totalDist > 0.5) {
      const hitDist = this._raycastObstacle(carFocus, rawPos);
      if (hitDist !== null && hitDist < totalDist) {
        targetScale = Math.max(0.45, (hitDist - 0.55) / totalDist);
      }
    }
    if (targetScale < this.tvObstacleScale) {
      this.tvObstacleScale = targetScale;
    } else {
      this.tvObstacleScale += (targetScale - this.tvObstacleScale) * Math.min(1, dt * 4.5);
    }

    outPos.copy(carFocus).addScaledVector(offset, this.tvObstacleScale);

    // Smooth continuous ground clearance (instant lift above continuous road/terrain, gentle descent -> zero jitter)
    const minY = this._getMinSafeCameraY(outPos, minClearance);
    const neededLift = Math.max(0, minY - outPos.y);
    if (neededLift >= this.tvSmoothExtraLift) {
      this.tvSmoothExtraLift = neededLift;
    } else {
      this.tvSmoothExtraLift += (neededLift - this.tvSmoothExtraLift) * Math.min(1, dt * 5.0);
    }
    outPos.y += this.tvSmoothExtraLift;
  }

  _computeCameraShake(amplitude, outVec) {
    if (amplitude <= 0.0001) {
      outVec.set(0, 0, 0);
      return;
    }
    const t = this.tvShakeTime;
    outVec.set(
      (Math.sin(t * 14.5) * 0.65 + Math.sin(t * 23.1) * 0.35) * amplitude,
      (Math.sin(t * 17.2 + 1.3) * 0.65 + Math.cos(t * 27.4) * 0.35) * amplitude,
      (Math.cos(t * 13.1 + 2.1) * 0.6 + Math.sin(t * 21.8) * 0.4) * amplitude
    );
  }

  _applyCameraRoll(rollRad, baseUp = null) {
    if (Math.abs(rollRad) < 0.0005) {
      if (baseUp) {
        this.camera.up.copy(baseUp);
      } else {
        this.camera.up.set(0, 1, 0);
      }
      return;
    }
    const lookDir = this.cameraLookTarget.clone().sub(this.camera.position);
    if (lookDir.lengthSq() < 1e-6) {
      this.camera.up.set(0, 1, 0);
      return;
    }
    lookDir.normalize();
    const refUp = baseUp ? baseUp.clone().normalize() : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(lookDir, refUp);
    if (right.lengthSq() < 1e-6) {
      this.camera.up.set(0, 1, 0);
      return;
    }
    right.normalize();
    const orthoUp = new THREE.Vector3().crossVectors(right, lookDir).normalize();
    this.camera.up
      .copy(orthoUp)
      .multiplyScalar(Math.cos(rollRad))
      .addScaledVector(right, Math.sin(rollRad))
      .normalize();
  }

  _updateReplayTvCamera(dt, carPos, forward, up, left, speedKmh = 0) {
    this.tvShakeTime += dt;
    const samples = this.trackSamples;
    const carSpeedMs = Math.max(0, speedKmh / 3.6);
    const distToCam = this.tvCamActive ? this.tvCamPos.distanceTo(carPos) : Infinity;
    const toCar = carPos.clone().sub(this.tvCamPos);
    const passedCamDist = toCar.dot(
      this.tvCamShotType === 'fixed_curb_pass' ? this.tvAnchorForward : forward
    );

    // Determine whether to cut to the next TV broadcast / cinematic camera shot
    let needCut = !this.tvCamActive || distToCam > 270;
    if (!needCut) {
      const shot = this.tvCamShotType;
      if (shot === 'fixed_curb_pass') {
        // Cut crisply right after the car rockets past the fixed lens and exits frame
        if (passedCamDist > 0 && this.tvPassedTime < 0) {
          this.tvPassedTime = this.tvCamAge;
        }
        const postPassElapsed = this.tvPassedTime >= 0 ? this.tvCamAge - this.tvPassedTime : 0;
        const exitedFrame =
          (this.tvPassedTime >= 0 && (passedCamDist > 16 || postPassElapsed > 0.42)) ||
          this.tvCamAge > 5.8;
        if (exitedFrame) needCut = true;
      } else if (shot === 'front_chase' || shot === 'side_low_chase') {
        if (this.tvCamAge >= this.tvCamDuration) needCut = true;
      } else if (shot === 'close_static_pan') {
        const pulledAway =
          this.tvCamAge > 1.8 &&
          (passedCamDist > 92 || (passedCamDist > 52 && distToCam > 130) || this.tvCamAge > 6.5);
        if (pulledAway) needCut = true;
      } else {
        // trackside_rail / high_crane
        const pulledFarAway =
          this.tvCamAge > 2.2 &&
          (passedCamDist > 135 || (passedCamDist > 75 && distToCam > 195) || this.tvCamAge > 8.0);
        if (pulledFarAway) needCut = true;
      }

      // If a trackside camera becomes continuously occluded by scenery (grandstand, pit building, trees, signs), cut immediately
      if (!needCut && shot !== 'front_chase' && shot !== 'side_low_chase') {
        this.tvOcclusionCheckAccum += dt;
        if (this.tvOcclusionCheckAccum >= 0.15) {
          const checkDt = this.tvOcclusionCheckAccum;
          this.tvOcclusionCheckAccum = 0;
          const carFocus = carPos.clone().add(new THREE.Vector3(0, 0.9, 0));
          const isBlocked = this._raycastObstacle(carFocus, this.tvCamPos) !== null;
          this.tvOccludedTimer = isBlocked ? this.tvOccludedTimer + checkDt : 0;
          if (this.tvOccludedTimer >= 0.35 && this.tvCamAge > 0.3) {
            needCut = true;
          }
        }
      }
    }

    if (needCut) {
      // Dynamic broadcast rotation mixing high-speed fixed flybys, aggressive front/side chase cams,
      // low-angle static curb pans, and classic trackside rail / crane coverage.
      const TV_SHOT_SEQUENCE = [
        'fixed_curb_pass',
        'front_chase',
        'close_static_pan',
        'side_low_chase',
        'trackside_rail',
        'fixed_curb_pass',
        'front_chase',
        'high_crane',
      ];
      let nextShot = TV_SHOT_SEQUENCE[this.tvCamShotCounter % TV_SHOT_SEQUENCE.length];
      this.tvCamShotCounter += 1;
      // Avoid waiting too long on a fixed flyby when starting from very low speed
      if (nextShot === 'fixed_curb_pass' && speedKmh < 45) {
        nextShot = 'front_chase';
      }

      this.tvCamShotType = nextShot;
      this.tvCamSide = this.tvCamShotCounter % 2 === 0 ? 1 : -1;
      this.tvCamAge = 0;
      this.tvPassedTime = -1;
      this.tvRailTraveledM = 0;
      this.tvRailSpeed = 0;
      this.tvObstacleScale = 1.0;
      this.tvOccludedTimer = 0;
      this.tvOcclusionCheckAccum = 0;
      this.tvSmoothExtraLift = 0;

      const initFrontChase = () => {
        this.tvCamShotType = 'front_chase';
        this.tvCamDuration = 4.2;
        this.tvChaseForward.copy(forward).normalize();
        this.tvChaseUp.copy(up).normalize();
        const chaseLeft = new THREE.Vector3().crossVectors(this.tvChaseUp, this.tvChaseForward).normalize();
        const rawPos = carPos
          .clone()
          .addScaledVector(this.tvChaseForward, 7.4)
          .addScaledVector(chaseLeft, 2.5 * this.tvCamSide)
          .addScaledVector(this.tvChaseUp, 1.08);
        this._applyChaseSafePos(carPos, up, rawPos, 0.62, 0.016, this.tvCamPos);
        this.tvChasePos.copy(this.tvCamPos);

        this.camera.fov = 55;
        this.camera.position.copy(this.tvCamPos);
        this.cameraLookTarget.copy(carPos).addScaledVector(up, 0.65).addScaledVector(forward, 0.15);
        this._applyCameraRoll(0.022 * this.tvCamSide);
        this.camera.lookAt(this.cameraLookTarget);
      };

      if (nextShot === 'fixed_curb_pass') {
        // Stationary low curb camera: car charges from depth and blasts right past the lens cleanly in frame
        this.tvCamHeight = 0.78;
        this.tvCamLatExtra = 2.6;
        const aheadDistM = Math.max(44, Math.min(115, 24 + carSpeedMs * 1.45));
        let placed = true;

        if (samples && samples.length > 20) {
          const N = samples.length;
          const bestIdx = this._findNearestTrackSampleIdx(carPos);
          const aheadSteps = Math.max(6, Math.round(aheadDistM / this.trackSegLenM));
          const anchorIdx = (bestIdx + aheadSteps) % N;
          this.tvCamAnchorIdx = anchorIdx;
          this.tvRailIdxFloat = anchorIdx;

          // Aim fixed lens slightly upstream toward the oncoming track centerline so the whole car fits cleanly in frame
          const lookBackSteps = Math.max(2, Math.round(14 / this.trackSegLenM));
          const lookIdx = (anchorIdx - lookBackSteps + N) % N;
          const ls = samples[lookIdx];
          this.tvFixedLookTarget.set(ls.x, ls.y + 0.82, ls.z);

          placed = this._placeClearTracksideCamera(
            anchorIdx,
            this.tvFixedLookTarget,
            this.tvCamSide,
            this.tvCamLatExtra,
            this.tvCamHeight,
            this.tvCamPos,
            this.tvAnchorForward
          );
        } else {
          const right = new THREE.Vector3(-forward.z, 0, forward.x).normalize();
          this.tvAnchorForward.copy(forward).normalize();
          this.tvCamPos
            .copy(carPos)
            .addScaledVector(forward, aheadDistM)
            .addScaledVector(right, (5.5 + this.tvCamLatExtra) * this.tvCamSide)
            .add(new THREE.Vector3(0, this.tvCamHeight, 0));
          this.tvFixedLookTarget
            .copy(carPos)
            .addScaledVector(forward, Math.max(10, aheadDistM - 14))
            .add(new THREE.Vector3(0, 0.82, 0));
        }

        if (!placed) {
          initFrontChase();
        } else {
          this.camera.fov = 50;
          this.camera.position.copy(this.tvCamPos);
          this.cameraLookTarget.copy(this.tvFixedLookTarget);
          this.camera.up.set(0, 1, 0);
          this.camera.lookAt(this.cameraLookTarget);
        }
      } else if (nextShot === 'front_chase') {
        initFrontChase();
      } else if (nextShot === 'side_low_chase') {
        // Stabilized low sweeping side-tracking shot gliding from front-3/4 to rear-3/4 with full vehicle framing
        this.tvCamDuration = 4.0;
        this.tvChaseForward.copy(forward).normalize();
        this.tvChaseUp.copy(up).normalize();
        const chaseLeft = new THREE.Vector3().crossVectors(this.tvChaseUp, this.tvChaseForward).normalize();
        const rawPos = carPos
          .clone()
          .addScaledVector(this.tvChaseForward, 4.4)
          .addScaledVector(chaseLeft, 4.6 * this.tvCamSide)
          .addScaledVector(this.tvChaseUp, 0.88);
        this._applyChaseSafePos(carPos, up, rawPos, 0.58, 0.016, this.tvCamPos);
        this.tvChasePos.copy(this.tvCamPos);

        this.camera.fov = 55;
        this.camera.position.copy(this.tvCamPos);
        this.cameraLookTarget.copy(carPos).addScaledVector(up, 0.62);
        this._applyCameraRoll(-0.018 * this.tvCamSide);
        this.camera.lookAt(this.cameraLookTarget);
      } else if (nextShot === 'close_static_pan') {
        // Fixed low curb camera that smoothly pans as the car blasts past, then zooms into the receding tail
        this.tvCamHeight = 0.95;
        this.tvCamLatExtra = 3.2;
        const aheadDistM = Math.max(55, Math.min(125, 42 + speedKmh * 0.28));
        let placed = true;

        if (samples && samples.length > 20) {
          const N = samples.length;
          const bestIdx = this._findNearestTrackSampleIdx(carPos);
          const aheadSteps = Math.max(8, Math.round(aheadDistM / this.trackSegLenM));
          const anchorIdx = (bestIdx + aheadSteps) % N;
          this.tvCamAnchorIdx = anchorIdx;
          this.tvRailIdxFloat = anchorIdx;
          const anchorRef = new THREE.Vector3(samples[anchorIdx].x, samples[anchorIdx].y + 0.9, samples[anchorIdx].z);
          placed = this._placeClearTracksideCamera(
            anchorIdx,
            anchorRef,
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

        if (!placed) {
          initFrontChase();
        } else {
          this.camera.position.copy(this.tvCamPos);
          this.cameraLookTarget.copy(carPos).add(new THREE.Vector3(0, 0.78, 0));
          this.camera.up.set(0, 1, 0);
          this.camera.lookAt(this.cameraLookTarget);
        }
      } else {
        // trackside_rail (mid-height rail glide) or high_crane (sweeping aerial overview)
        const isCrane = nextShot === 'high_crane';
        this.tvCamHeight = isCrane ? 12.6 : 5.2;
        this.tvCamLatExtra = isCrane ? 16.0 : 8.2;
        this.tvRailMaxM = isCrane ? 62 : 48;
        const aheadDistM = Math.max(95, Math.min(160, 95 + speedKmh * 0.20));
        let placed = true;

        if (samples && samples.length > 20) {
          const N = samples.length;
          const bestIdx = this._findNearestTrackSampleIdx(carPos);
          const aheadSteps = Math.max(12, Math.round(aheadDistM / this.trackSegLenM));
          const anchorIdx = (bestIdx + aheadSteps) % N;
          this.tvCamAnchorIdx = anchorIdx;
          this.tvRailIdxFloat = anchorIdx;
          const anchorRef = new THREE.Vector3(samples[anchorIdx].x, samples[anchorIdx].y + 1.0, samples[anchorIdx].z);
          placed = this._placeClearTracksideCamera(
            anchorIdx,
            anchorRef,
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

        if (!placed) {
          initFrontChase();
        } else {
          this.camera.position.copy(this.tvCamPos);
          this.cameraLookTarget.copy(carPos).add(new THREE.Vector3(0, 0.85, 0));
          this.camera.up.set(0, 1, 0);
          this.camera.lookAt(this.cameraLookTarget);
        }
      }

      this.tvCamActive = true;
      this._cameraDidCut = true;
      this.camera.updateProjectionMatrix();
      return;
    }

    // ==================== PER-FRAME UPDATE BY SHOT TYPE ====================
    this.tvCamAge += dt;
    const shot = this.tvCamShotType;
    const shakeVec = new THREE.Vector3();

    if (shot === 'fixed_curb_pass') {
      // Strictly stationary camera with very subtle aerodynamic buffeting right as the car passes
      const liveDist = this.tvCamPos.distanceTo(carPos);
      const blastFactor = Math.max(0, 1 - liveDist / 14) * Math.min(1.1, carSpeedMs / 55);
      this._computeCameraShake(blastFactor * blastFactor * 0.018, shakeVec);

      this.camera.position.copy(this.tvCamPos).add(shakeVec);
      this.cameraLookTarget.copy(this.tvFixedLookTarget);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.cameraLookTarget);

      // Keep crisp wide-normal lens so the passing vehicle stays cleanly framed
      const targetFov = 50 + blastFactor * 2.5;
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (shot === 'front_chase') {
      // Smoothly track car heading in car-relative coordinates (zero world-space velocity lag -> car never clips out of frame!)
      this.tvChaseForward.lerp(forward, Math.min(1, dt * 7.5)).normalize();
      this.tvChaseUp.lerp(up, Math.min(1, dt * 6.0)).normalize();
      const chaseLeft = new THREE.Vector3().crossVectors(this.tvChaseUp, this.tvChaseForward).normalize();

      const progress = Math.min(1, this.tvCamAge / Math.max(0.1, this.tvCamDuration));
      const speedNorm = Math.min(1.1, speedKmh / 260);
      // Gradually close in on the front 3/4 while keeping generous margin so the full vehicle remains framed
      const aheadDist = 7.4 - progress * 1.1 + speedNorm * 0.45;
      const latDist = (2.5 - progress * 0.45) * this.tvCamSide;
      const height = 1.08 - progress * 0.16;

      const rawPos = carPos
        .clone()
        .addScaledVector(this.tvChaseForward, aheadDist)
        .addScaledVector(chaseLeft, latDist)
        .addScaledVector(this.tvChaseUp, height);
      this._applyChaseSafePos(carPos, up, rawPos, 0.62, dt, this.tvCamPos);
      this.tvChasePos.copy(this.tvCamPos);

      // Gimbal-stabilized camera car (no jitter/shake) locked directly onto vehicle center
      this.camera.position.copy(this.tvCamPos);
      this.cameraLookTarget
        .copy(carPos)
        .addScaledVector(up, 0.65)
        .addScaledVector(forward, 0.15);
      this._applyCameraRoll((0.022 - progress * 0.008) * this.tvCamSide);
      this.camera.lookAt(this.cameraLookTarget);

      const targetFov = Math.min(62, 54 + speedKmh * 0.032);
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 5.0);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (shot === 'side_low_chase') {
      // Smoothly track car heading in car-relative coordinates (zero velocity lag)
      this.tvChaseForward.lerp(forward, Math.min(1, dt * 8.0)).normalize();
      this.tvChaseUp.lerp(up, Math.min(1, dt * 6.0)).normalize();
      const chaseLeft = new THREE.Vector3().crossVectors(this.tvChaseUp, this.tvChaseForward).normalize();

      const progress = Math.min(1, this.tvCamAge / Math.max(0.1, this.tvCamDuration));
      // Sweep cleanly from front-3/4 (+4.4m) past the doors to rear-3/4 (-3.8m) with full car in frame
      const foreAft = 4.4 - progress * 8.2;
      const latDist = (4.6 - Math.sin(progress * Math.PI) * 0.35) * this.tvCamSide;
      const height = 0.88 + progress * 0.28;

      const rawPos = carPos
        .clone()
        .addScaledVector(this.tvChaseForward, foreAft)
        .addScaledVector(chaseLeft, latDist)
        .addScaledVector(this.tvChaseUp, height);
      this._applyChaseSafePos(carPos, up, rawPos, 0.58, dt, this.tvCamPos);
      this.tvChasePos.copy(this.tvCamPos);

      this.camera.position.copy(this.tvCamPos);
      this.cameraLookTarget.copy(carPos).addScaledVector(up, 0.62);
      this._applyCameraRoll(-0.018 * this.tvCamSide);
      this.camera.lookAt(this.cameraLookTarget);

      const targetFov = Math.min(60, 53 + speedKmh * 0.028);
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 5.0);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (shot === 'close_static_pan') {
      // Stationary low curb position with zero-lag center tracking & minimal pass buffeting
      const liveDist = this.tvCamPos.distanceTo(carPos);
      const blastFactor = Math.max(0, 1 - liveDist / 16) * Math.min(1.1, carSpeedMs / 55);
      this._computeCameraShake(blastFactor * blastFactor * 0.012, shakeVec);

      this.camera.position.copy(this.tvCamPos).add(shakeVec);
      this.cameraLookTarget.copy(carPos).add(new THREE.Vector3(0, 0.78, 0));
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.cameraLookTarget);

      // Wide framing during close pass (~62°) transitioning smoothly to telephoto (~24°) as car pulls away
      const targetFov = Math.max(24, Math.min(62, 64 - (liveDist - 12) * 0.36));
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 7.5);
      this.camera.updateProjectionMatrix();
      return;
    }

    // trackside_rail / high_crane: approach -> brief parallel rail glide -> telephoto departure
    let targetRailSpeed = 0;
    if (passedCamDist >= -28 && this.tvRailTraveledM < this.tvRailMaxM && carSpeedMs > 6) {
      const remainFrac = Math.max(0, Math.min(1, (this.tvRailMaxM - this.tvRailTraveledM) / 14));
      const entryFrac = Math.max(0, Math.min(1, (passedCamDist + 28) / 22));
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

    this.camera.position.copy(this.tvCamPos);
    this.cameraLookTarget.copy(carPos).add(new THREE.Vector3(0, 0.85, 0));
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.cameraLookTarget);

    const liveDist = this.camera.position.distanceTo(carPos);
    const targetFov = Math.max(20, Math.min(52, 54 - (liveDist - 16) * 0.24));
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();
  }

  snapCameraToTarget(targetObject) {
    if (!targetObject) return;
    this.tvCamActive = false;
    this._cameraDidCut = true;
    this.camera.up.set(0, 1, 0);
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

    const activeCamId = this.getCameraMode().id;
    const isTracksideTv =
      activeCamId === 'replay_tv' &&
      this.tvCamShotType !== 'front_chase' &&
      this.tvCamShotType !== 'side_low_chase';

    return {
      position: { x: pos.x, y: pos.y, z: pos.z },
      forward: { x: this._camForward.x, y: this._camForward.y, z: this._camForward.z },
      up: { x: this._camUp.x, y: this._camUp.y, z: this._camUp.z },
      velocity: { x: this._camVelocity.x, y: this._camVelocity.y, z: this._camVelocity.z },
      didCut,
      isTracksideTv,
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
