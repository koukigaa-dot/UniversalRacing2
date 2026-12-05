import * as THREE from 'three';
import { buildCircuitSceneGroup } from '../circuits/CircuitBuilder.js';

const CAMERA_MODES = [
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
    this.cameraLookTarget = new THREE.Vector3();
    this.cameraCurrentPos = new THREE.Vector3(0, 4, -9);
    this.orbitAngle = 0;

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

  cycleCameraMode() {
    this.cameraModeIndex = (this.cameraModeIndex + 1) % CAMERA_MODES.length;
    return CAMERA_MODES[this.cameraModeIndex];
  }

  getCameraMode() {
    return CAMERA_MODES[this.cameraModeIndex];
  }

  updateCamera(dt, targetObject, mode = 'driving', speedKmh = 0, visualSpec = null) {
    if (!targetObject) return;

    const carPos = targetObject.position;
    const chaseDist = visualSpec?.chaseDist ?? 6.1;
    const chaseHeight = visualSpec?.chaseHeight ?? 2.2;
    const hoodCam = visualSpec?.hoodCam ?? [0, 1.22, 0.4];
    const bumperCam = visualSpec?.bumperCam ?? [0, 0.52, 2.2];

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

    const camMode = CAMERA_MODES[this.cameraModeIndex].id;
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(targetObject.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(targetObject.quaternion);
    const left = new THREE.Vector3(1, 0, 0).applyQuaternion(targetObject.quaternion);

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
      this.camera.lookAt(carPos.clone().addScaledVector(forward, 28).addScaledVector(up, bumperCam[1] - 0.04));
    }
  }

  snapCameraToTarget(targetObject) {
    if (!targetObject) return;
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(targetObject.quaternion);
    this.cameraCurrentPos.copy(targetObject.position).addScaledVector(forward, -6.1).add(new THREE.Vector3(0, 2.25, 0));
    this.cameraLookTarget.copy(targetObject.position).addScaledVector(forward, 5.5);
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
