import * as THREE from 'three';
import {
  ASPIRATION_TYPES,
  BODY_COLOR_PRESETS,
  CHARGER_COUNTS,
  DISP_PER_CYL_MAX,
  DISP_PER_CYL_MIN,
  DRIVETRAINS,
  ENGINE_CATEGORIES,
  ENGINE_LAYOUTS,
  GENERAL_ENGINE_TYPES,
  REAL_ENGINE_TYPES,
  TCS_LEVELS,
  TIRE_TYPES,
  TRANSMISSION_TYPES,
  TURBO_TYPES,
  VEHICLE_CATEGORIES,
  WHEEL_DESIGNS,
  computeEngineDynoCurve,
  createDefaultCarSetup,
  createDefaultGearRatios,
  getCategoryById,
  getChargerCount,
  getDefaultBoostBar,
  getEffectiveEngineSpec,
  getEngineById,
  getEngineSelectionPatch,
  getMaxBoostBar,
  getTireById,
  getTransmissionById,
  getTurboById,
} from '../config/defaults.js';
import { buildVehicleBody, getVehicleVisualSpec } from '../vehicles/VehicleModelFactory.js';
import { createWheelAssembly } from '../vehicles/WheelFactory.js';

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

function getDriveCode(setup) {
  if (setup.drivetrain === 'FF') return 'FF';
  if (setup.drivetrain === '4WD') return '4WD';
  if (setup.engineLayout === 'middle') return 'MR';
  if (setup.engineLayout === 'rear') return 'RR';
  return 'FR';
}

function formatTorqueDisplay(val, step = 1) {
  const n = Number(val) || 0;
  if (n >= 1000) return Math.round(n).toLocaleString();
  if (step < 1 || Math.abs(n - Math.round(n)) > 1e-3) {
    return n.toFixed(1);
  }
  return String(Math.round(n));
}

export class GarageModal {
  constructor(stateManager, onClose, onPreviewRev = null) {
    this.state = stateManager;
    this.onClose = onClose;
    this.onPreviewRev = onPreviewRev;
    this.openItemId = null;
    this.engineCategoryTab = null; // null => follow active engine's category ('general' | 'real')
    this.isVisible = false;

    this.backdrop = document.getElementById('modal-garage');
    this.bodyEl = document.getElementById('garage-body');
    this.elCatName = document.getElementById('garage-cat-name');
    this.elCatSub = document.getElementById('garage-cat-sub');
    this.elSummary = document.getElementById('garage-summary');
    this.elDynoAsp = document.getElementById('garage-dyno-asp');
    this.previewCanvas = document.getElementById('garage-preview-canvas');

    // Dedicated lightweight 3D preview renderer state (initialized lazily on first open)
    this._preview = null;
    this._previewRaf = 0;
    this._previewOrbit = 0.62;
    this._previewDragging = false;
    this._previewLastX = 0;

    document.getElementById('btn-garage-close')?.addEventListener('click', () => this.onClose());
    document.getElementById('btn-garage-reset')?.addEventListener('click', () => {
      this.state.resetCurrentCategorySetup();
      this.render();
    });
    document.getElementById('btn-garage-rev-test')?.addEventListener('click', () => {
      if (!this.onPreviewRev) return;
      const s = this.state.carSetup;
      this.onPreviewRev(s.engineTypeId, s.revLimit, s);
    });

    this._bindPreviewDrag();
    this._onResize = this._onResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  setVisible(visible) {
    this.isVisible = Boolean(visible);
    this.backdrop.classList.toggle('hidden', !this.isVisible);
    if (this.isVisible) {
      this.engineCategoryTab = null;
      this._ensurePreviewInit();
      this.render();
      this._resizePreview();
      this._startPreviewLoop();
    } else {
      this._stopPreviewLoop();
    }
  }

  _onResize() {
    if (!this.isVisible) return;
    this._resizePreview();
    const setup = this.state.carSetup;
    this._drawEngineDynoChart(setup, computeEngineDynoCurve(setup));
  }

  // ==================== 3D VEHICLE PREVIEW (OVERVIEW TOP) ====================
  _bindPreviewDrag() {
    if (!this.previewCanvas) return;
    const stage = this.previewCanvas.parentElement;
    if (!stage) return;

    const onDown = (clientX) => {
      this._previewDragging = true;
      this._previewLastX = clientX;
    };
    const onMove = (clientX) => {
      if (!this._previewDragging) return;
      const dx = clientX - this._previewLastX;
      this._previewLastX = clientX;
      this._previewOrbit -= dx * 0.012;
    };
    const onUp = () => {
      this._previewDragging = false;
    };

    stage.addEventListener('mousedown', (e) => onDown(e.clientX));
    window.addEventListener('mousemove', (e) => onMove(e.clientX));
    window.addEventListener('mouseup', onUp);

    stage.addEventListener('touchstart', (e) => {
      if (e.touches[0]) onDown(e.touches[0].clientX);
    }, { passive: true });
    stage.addEventListener('touchmove', (e) => {
      if (e.touches[0]) onMove(e.touches[0].clientX);
    }, { passive: true });
    stage.addEventListener('touchend', onUp);
  }

  _ensurePreviewInit() {
    if (this._preview || !this.previewCanvas) return;
    const renderer = new THREE.WebGLRenderer({
      canvas: this.previewCanvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 100);

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.9);
    rimLight.position.set(-6, 4, -5);
    scene.add(rimLight);

    // Subtle showroom turntable disc & ring
    const floorGeo = new THREE.CircleGeometry(3.2, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.42,
      metalness: 0.35,
      transparent: true,
      opacity: 0.85,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    scene.add(floor);

    const ringGeo = new THREE.RingGeometry(2.75, 2.86, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38d6ff,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    scene.add(ring);

    const carRoot = new THREE.Group();
    const chassisGroup = new THREE.Group();
    carRoot.add(chassisGroup);
    scene.add(carRoot);

    const wheels = {};
    for (const key of WHEEL_KEYS) {
      const pivot = new THREE.Group();
      const camberGroup = new THREE.Group();
      const spinGroup = new THREE.Group();
      pivot.add(camberGroup);
      camberGroup.add(spinGroup);
      carRoot.add(pivot);
      wheels[key] = { pivot, camberGroup, spinGroup, stationaryObj: null, spinObj: null };
    }

    this._preview = {
      renderer,
      scene,
      camera,
      carRoot,
      chassisGroup,
      bodyGroup: null,
      bodyMaterial: null,
      wheels,
      builtCategoryId: null,
      builtWheelId: null,
      builtTireId: null,
      visualSpec: getVehicleVisualSpec(this.state.carSetup.categoryId),
    };
  }

  _resizePreview() {
    if (!this._preview || !this.previewCanvas) return;
    const stage = this.previewCanvas.parentElement;
    const w = Math.max(120, stage?.clientWidth || 300);
    const h = Math.max(90, stage?.clientHeight || 190);
    this._preview.renderer.setSize(w, h, false);
    this._preview.camera.aspect = w / h;
    this._preview.camera.updateProjectionMatrix();
  }

  _syncPreviewVehicle(setup) {
    if (!this._preview) return;
    const pv = this._preview;
    const catChanged = setup.categoryId !== pv.builtCategoryId;
    const wheelChanged = setup.wheelId !== pv.builtWheelId;
    const tireChanged = setup.tireId !== pv.builtTireId;

    if (catChanged) {
      if (pv.bodyGroup) {
        pv.chassisGroup.remove(pv.bodyGroup);
        disposeObject3D(pv.bodyGroup);
      }
      const built = buildVehicleBody(setup.categoryId, setup.bodyColor);
      pv.bodyGroup = built.group;
      pv.bodyMaterial = built.bodyMaterial;
      pv.chassisGroup.add(pv.bodyGroup);
      pv.builtCategoryId = setup.categoryId;
      pv.visualSpec = getVehicleVisualSpec(setup.categoryId);
    } else if (pv.bodyMaterial) {
      pv.bodyMaterial.color.set(setup.bodyColor);
    }

    if (catChanged || wheelChanged || tireChanged) {
      const spec = pv.visualSpec;
      for (const key of WHEEL_KEYS) {
        const w = pv.wheels[key];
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
          wheelId: setup.wheelId,
          radius: spec.wheelRadius,
          width,
          side,
          tireId: setup.tireId,
        });
        w.camberGroup.add(stationaryGroup);
        w.spinGroup.add(spinGroup);
        w.stationaryObj = stationaryGroup;
        w.spinObj = spinGroup;
      }
      pv.builtWheelId = setup.wheelId;
      pv.builtTireId = setup.tireId;
    }

    // Position wheels & apply live camber / toe alignment
    const cat = getCategoryById(setup.categoryId);
    const halfWb = cat.wheelbase * 0.5;
    const halfTrk = cat.trackWidth * 0.5;
    const baseY = pv.visualSpec.wheelRadius;
    const fCam = THREE.MathUtils.degToRad(setup.frontCamberDeg);
    const rCam = THREE.MathUtils.degToRad(setup.rearCamberDeg);
    const fToe = THREE.MathUtils.degToRad(setup.frontToeDeg);
    const rToe = THREE.MathUtils.degToRad(setup.rearToeDeg);

    for (const key of WHEEL_KEYS) {
      const w = pv.wheels[key];
      const isFront = key === 'FL' || key === 'FR';
      const side = key === 'FL' || key === 'RL' ? 1 : -1;
      w.pivot.position.set(side * halfTrk, baseY, isFront ? halfWb : -halfWb);
      w.pivot.rotation.y = -side * (isFront ? fToe : rToe);
      w.camberGroup.rotation.z = -(isFront ? fCam : rCam) * side;
    }
  }

  _startPreviewLoop() {
    if (this._previewRaf) return;
    let last = performance.now();
    const tick = (now) => {
      if (!this.isVisible || !this._preview) {
        this._previewRaf = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (!this._previewDragging) {
        this._previewOrbit += dt * 0.28;
      }
      const pv = this._preview;
      const radius = (pv.visualSpec?.chaseDist || 6.0) * 0.86;
      const height = (pv.visualSpec?.chaseHeight || 2.1) * 0.82;
      pv.camera.position.set(
        Math.sin(this._previewOrbit) * radius,
        height,
        Math.cos(this._previewOrbit) * radius
      );
      pv.camera.lookAt(0, 0.58, 0);
      pv.renderer.render(pv.scene, pv.camera);
      this._previewRaf = requestAnimationFrame(tick);
    };
    this._previewRaf = requestAnimationFrame(tick);
  }

  _stopPreviewLoop() {
    if (this._previewRaf) {
      cancelAnimationFrame(this._previewRaf);
      this._previewRaf = 0;
    }
  }

  // ==================== LEFT 30%: OVERVIEW SUMMARY & DYNO ====================
  _updateOverview() {
    const setup = this.state.carSetup;
    const cat = getCategoryById(setup.categoryId);
    const tire = getTireById(setup.tireId);
    const engine = getEffectiveEngineSpec(setup);
    const layout = ENGINE_LAYOUTS.find((l) => l.id === setup.engineLayout) || ENGINE_LAYOUTS[0];
    const dyno = computeEngineDynoCurve(setup);

    const fPct = Math.round(layout.frontWeightRatio * 100);
    const rPct = 100 - fPct;
    if (this.elCatName) this.elCatName.textContent = cat.name;
    if (this.elCatSub) {
      this.elCatSub.textContent = `${cat.en} · ${cat.baseMass.toLocaleString()} kg · ${fPct}:${rPct}`;
    }

    const dfF = Math.min(setup.downforceFront, cat.maxDownforceSetting);
    const dfR = Math.min(setup.downforceRear, cat.maxDownforceSetting);
    const driveCode = getDriveCode(setup);
    const txType = setup.transmissionType || 'SCT';
    const isCvt = txType === 'CVT';
    const driveLine = isCvt
      ? `${driveCode} / CVT`
      : `${driveCode} / ${txType}-${setup.shiftMode} / ${setup.gearCount}速`;

    const asp = setup.aspiration || 'NA';
    const turboType = setup.turboType || 'mid';
    const chargerCount = getChargerCount(setup);
    const countSuffix = asp !== 'NA' && chargerCount > 1 ? `×${chargerCount}` : '';
    const boostBar = asp === 'NA' ? 0 : (setup.boostBar || 0);
    if (this.elDynoAsp) {
      this.elDynoAsp.textContent =
        asp === 'NA'
          ? 'NA'
          : asp === 'SC'
            ? `SC${countSuffix} ${boostBar.toFixed(2)} bar`
            : `TB ${getTurboById(turboType).name.replace('ターボ', '')}${countSuffix} ${boostBar.toFixed(2)} bar`;
    }

    const brakePct = Math.round(setup.brakePowerPct ?? 100);
    const fmtToe = (deg) => `${deg >= 0 ? '+' : ''}${deg.toFixed(2)}°`;
    const fmtCam = (deg) => `${deg.toFixed(1)}°`;

    const kvRow = (key, val) => `
      <div class="garage-sum-kv">
        <span class="garage-sum-key">${key}</span>
        <span class="garage-sum-colon">:</span>
        <span class="garage-sum-val">${val}</span>
      </div>`;

    if (this.elSummary) {
      this.elSummary.innerHTML = `
        <div class="garage-sum-group">
          <div class="garage-sum-title">タイヤ・空力</div>
          ${kvRow('タイヤ', `${tire.code} | DF ${dfF}/${dfR}`)}
        </div>

        <div class="garage-sum-group">
          <div class="garage-sum-title">駆動系・ギア</div>
          <div class="garage-sum-slash">${driveLine}</div>
        </div>

        <div class="garage-sum-group">
          <div class="garage-sum-title">エンジン${engine.category === 'real' ? ' · REAL' : ''}</div>
          ${kvRow('馬力', `${Math.round(dyno.peakPowerPS).toLocaleString()}ps@${dyno.peakPowerRpm.toLocaleString()}rpm`)}
          ${kvRow('トルク', `${dyno.peakTorqueKgfm >= 1000 ? Math.round(dyno.peakTorqueKgfm).toLocaleString() : dyno.peakTorqueKgfm.toFixed(1)}kgf･m@${dyno.peakTorqueRpm.toLocaleString()}rpm`)}
          <div class="garage-sum-slash">${engine.name} (${(engine.totalDispCC / 1000).toFixed(2)}L) / ${asp}${countSuffix}</div>
          ${engine.category === 'real' ? `<div class="garage-sum-sub">${engine.manufacturer} · ${engine.vehicleModel}</div>` : ''}
        </div>

        <div class="garage-sum-group">
          <div class="garage-sum-title">足回り・ブレーキ</div>
          ${kvRow('制動力倍率', `${brakePct}%`)}
          ${kvRow('固有振動数', `${setup.frontFreqHz.toFixed(1)}Hz / ${setup.rearFreqHz.toFixed(1)}Hz`)}
          ${kvRow('トー角', `${fmtToe(setup.frontToeDeg)} / ${fmtToe(setup.rearToeDeg)}`)}
          ${kvRow('キャンバー角', `${fmtCam(setup.frontCamberDeg)} / ${fmtCam(setup.rearCamberDeg)}`)}
        </div>
      `;
    }

    this._syncPreviewVehicle(setup);
    this._drawEngineDynoChart(setup, dyno);
  }

  // ==================== RIGHT 70%: PARTITIONED SETTINGS LIST ====================
  render() {
    this._updateOverview();
    const setup = this.state.carSetup;
    const scrollTop = this.bodyEl ? this.bodyEl.scrollTop : 0;

    const cat = getCategoryById(setup.categoryId);
    const wheel = WHEEL_DESIGNS.find((w) => w.id === setup.wheelId) || WHEEL_DESIGNS[0];
    const colorPreset = BODY_COLOR_PRESETS.find((c) => c.hex.toLowerCase() === setup.bodyColor.toLowerCase());
    const tire = getTireById(setup.tireId);
    const drive = DRIVETRAINS.find((d) => d.id === setup.drivetrain) || DRIVETRAINS[0];
    const txType = setup.transmissionType || 'SCT';
    const isCvt = txType === 'CVT';
    const tcs = TCS_LEVELS.find((t) => t.level === (setup.tcsLevel ?? 2)) || TCS_LEVELS[2];
    const layout = ENGINE_LAYOUTS.find((l) => l.id === setup.engineLayout) || ENGINE_LAYOUTS[0];
    const engine = getEffectiveEngineSpec(setup);
    const asp = setup.aspiration || 'NA';
    const turboType = setup.turboType || 'mid';
    const chargerCount = getChargerCount(setup);
    const maxBoostBar = getMaxBoostBar(asp, turboType);
    const curBoostBar = asp === 'NA' ? 0 : Math.min(maxBoostBar, Math.max(0.2, setup.boostBar ?? getDefaultBoostBar(asp, turboType)));
    const dfF = Math.min(setup.downforceFront, cat.maxDownforceSetting);
    const dfR = Math.min(setup.downforceRear, cat.maxDownforceSetting);
    const brakePct = Math.round(setup.brakePowerPct ?? 100);
    const fmtToe = (deg) => `${deg >= 0 ? '+' : ''}${deg.toFixed(2)}°`;

    const aspValueText =
      asp === 'NA'
        ? 'NA (自然吸気)'
        : asp === 'SC'
          ? `SC (${chargerCount}基) · ${curBoostBar.toFixed(2)} bar`
          : `TB (${getTurboById(turboType).name.replace('ターボ', '')} ×${chargerCount}) · ${curBoostBar.toFixed(2)} bar`;

    const partitions = [
      {
        title: '車種・外観 / VEHICLE & APPEARANCE',
        items: [
          { id: 'category', label: '車種カテゴリー', valueHtml: `${cat.name}` },
          { id: 'wheel', label: 'ホイールデザイン', valueHtml: `${wheel.name}` },
          {
            id: 'bodyColor',
            label: 'ボディカラー',
            valueHtml: `<span class="garage-color-chip" style="background:${setup.bodyColor}"></span><span>${colorPreset ? colorPreset.name : setup.bodyColor.toUpperCase()}</span>`,
          },
        ],
      },
      {
        title: 'タイヤ・空力 / TIRES & AERO',
        items: [
          { id: 'tire', label: 'タイヤ種類', valueHtml: `[${tire.code}] ${tire.name}` },
          { id: 'downforce', label: 'ダウンフォース (F / R)', valueHtml: `${dfF} / ${dfR}` },
        ],
      },
      {
        title: '駆動系・ギア / DRIVETRAIN & GEARBOX',
        items: [
          { id: 'drivetrain', label: '駆動方式', valueHtml: `${drive.name}` },
          { id: 'transmission', label: 'トランスミッション形式', valueHtml: `${txType}` },
          ...(!isCvt
            ? [
                { id: 'shiftMode', label: 'シフト操作方式', valueHtml: `${setup.shiftMode}` },
                { id: 'gearCount', label: 'トランスミッション段数', valueHtml: `${setup.gearCount}速` },
              ]
            : []),
          { id: 'gearRatios', label: isCvt ? 'CVT ファイナルギア比' : 'ギア比・ファイナルギア比', valueHtml: `Final ${setup.finalDrive.toFixed(2)}` },
          { id: 'tcs', label: 'トラクションコントロール (TCS)', valueHtml: `${tcs.label} (${tcs.short})` },
        ],
      },
      {
        title: 'エンジン / ENGINE',
        items: [
          { id: 'engineLayout', label: 'エンジン搭載レイアウト', valueHtml: `${layout.name}` },
          {
            id: 'engineType',
            label: 'エンジン形式',
            valueHtml: `${engine.category === 'real' ? '<span class="engine-cat-pill real">REAL</span>' : '<span class="engine-cat-pill general">GEN</span>'}<span>[${engine.id}] ${engine.name}</span>`,
          },
          { id: 'dispPerCyl', label: '1気筒当たり排気量', valueHtml: `${engine.dispPerCyl} cc (${(engine.totalDispCC / 1000).toFixed(2)} L)` },
          { id: 'aspiration', label: '吸気形式・過給器', valueHtml: aspValueText },
          { id: 'revLimit', label: 'レブリミット', valueHtml: `${Math.min(setup.revLimit, engine.maxRevLimit).toLocaleString()} rpm` },
          { id: 'maxTorque', label: 'ベース最大トルク (NA基準)', valueHtml: `${formatTorqueDisplay(setup.maxTorque, engine.torqueStep)} kgf･m` },
        ],
      },
      {
        title: '足回り・ブレーキ / SUSPENSION & BRAKES',
        items: [
          { id: 'brakePower', label: '制動力倍率', valueHtml: `${brakePct}%` },
          { id: 'springFreq', label: '固有振動数 (F / R)', valueHtml: `${setup.frontFreqHz.toFixed(1)}Hz / ${setup.rearFreqHz.toFixed(1)}Hz` },
          { id: 'toe', label: 'トー角 (F / R)', valueHtml: `${fmtToe(setup.frontToeDeg)} / ${fmtToe(setup.rearToeDeg)}` },
          { id: 'camber', label: 'キャンバー角 (F / R)', valueHtml: `${setup.frontCamberDeg.toFixed(1)}° / ${setup.rearCamberDeg.toFixed(1)}°` },
        ],
      },
    ];

    this.bodyEl.innerHTML = partitions
      .map(
        (part) => `
      <div class="garage-partition">
        <div class="garage-partition-header">
          <span class="garage-partition-title">${part.title}</span>
          <span class="garage-partition-line"></span>
        </div>
        ${part.items
          .map((item) => {
            const isOpen = this.openItemId === item.id;
            return `
            <div class="garage-setting-item${isOpen ? ' open' : ''}" data-item-wrap="${item.id}">
              <button type="button" class="garage-setting-row" data-toggle-item="${item.id}">
                <span class="garage-setting-label">${item.label}</span>
                <span class="garage-setting-right">
                  <span class="garage-setting-value" id="item-val-${item.id}">${item.valueHtml}</span>
                  <span class="garage-setting-chevron">▾</span>
                </span>
              </button>
              ${isOpen ? `<div class="garage-setting-dropdown">${this._renderDropdownContent(item.id, setup)}</div>` : ''}
            </div>`;
          })
          .join('')}
      </div>`
      )
      .join('');

    this.bodyEl.scrollTop = scrollTop;
    this._bindSettingEvents(setup);
  }

  _renderDropdownContent(itemId, setup) {
    const cat = getCategoryById(setup.categoryId);
    const maxDf = cat.maxDownforceSetting;
    const engine = getEffectiveEngineSpec(setup);
    const txType = setup.transmissionType || 'SCT';
    const isCvt = txType === 'CVT';
    const vSpec = getVehicleVisualSpec(setup.categoryId);
    const layout = ENGINE_LAYOUTS.find((l) => l.id === setup.engineLayout) || ENGINE_LAYOUTS[0];

    switch (itemId) {
      case 'category':
        return `
          <div class="garage-dropdown-subhead">
            <span>車種ごとにチューニング設定が自動保存されます</span>
          </div>
          <div class="option-grid-3">
            ${VEHICLE_CATEGORIES.map((v) => {
              const saved = this.state.carSetupsByCategory?.[v.id] || createDefaultCarSetup(v.id);
              return `
              <button type="button" class="choice-btn ${v.id === setup.categoryId ? 'active' : ''}" data-category="${v.id}">
                <strong>${v.name}</strong>
                <small>${v.en} · ${v.baseMass}kg · ${saved.engineTypeId} ${saved.aspiration || 'NA'}</small>
              </button>`;
            }).join('')}
          </div>`;

      case 'wheel':
        return `
          <div class="option-grid-5">
            ${WHEEL_DESIGNS.map(
              (w) => `
              <button type="button" class="choice-btn ${w.id === setup.wheelId ? 'active' : ''}" data-wheel="${w.id}">
                <strong>${w.name}</strong>
                <small>${w.spokes} Spokes</small>
              </button>`
            ).join('')}
          </div>`;

      case 'bodyColor':
        return `
          <div class="color-swatches">
            ${BODY_COLOR_PRESETS.map(
              (c) => `
              <button type="button" class="color-swatch ${c.hex.toLowerCase() === setup.bodyColor.toLowerCase() ? 'active' : ''}"
                title="${c.name}" style="background:${c.hex}" data-color="${c.hex}"></button>`
            ).join('')}
            <label class="color-picker-wrap">
              カスタム色:
              <input type="color" id="garage-custom-color" value="${setup.bodyColor}" />
            </label>
          </div>`;

      case 'tire':
        return `
          <div class="option-grid-2">
            ${TIRE_TYPES.map(
              (t) => `
              <button type="button" class="choice-btn ${t.id === setup.tireId ? 'active' : ''}" data-tire="${t.id}">
                <strong>[${t.code}] ${t.name}</strong>
                <small>DRY μ:${t.grip.toFixed(2)} · WET μ:${t.wetGrip.toFixed(2)} · 適正:${t.optTempMin}-${t.optTempMax}°C</small>
              </button>`
            ).join('')}
          </div>`;

      case 'downforce': {
        const dfF = Math.min(setup.downforceFront, maxDf);
        const dfR = Math.min(setup.downforceRear, maxDf);
        return `
          <div class="garage-dropdown-subhead">
            <span>速度²に比例 / ドラッグ連動</span>
            <strong>上限 ${maxDf}${cat.fanSuctionN ? ` · ファン吸引 +${Math.round(cat.fanSuctionN / 9.80665).toLocaleString()} kgf` : ''}</strong>
          </div>
          <div class="slider-row">
            <span>フロント DF</span>
            <input type="range" id="sl-df-f" min="0" max="${maxDf}" step="5" value="${dfF}" />
            <span class="slider-val" id="val-df-f">${dfF}</span>
          </div>
          <div class="slider-row">
            <span>リア DF</span>
            <input type="range" id="sl-df-r" min="0" max="${maxDf}" step="5" value="${dfR}" />
            <span class="slider-val" id="val-df-r">${dfR}</span>
          </div>`;
      }

      case 'drivetrain':
        return `
          <div class="option-grid-3">
            ${DRIVETRAINS.map(
              (d) => `
              <button type="button" class="choice-btn ${d.id === setup.drivetrain ? 'active' : ''}" data-drive="${d.id}">
                <strong>${d.name}</strong>
              </button>`
            ).join('')}
          </div>`;

      case 'transmission':
        return `
          <div class="option-grid-3">
            ${TRANSMISSION_TYPES.map(
              (tx) => `
              <button type="button" class="choice-btn ${tx.id === txType ? 'active' : ''}" data-txtype="${tx.id}">
                <strong>${tx.name}</strong>
                <small>${tx.desc}</small>
              </button>`
            ).join('')}
          </div>`;

      case 'shiftMode':
        return `
          <div class="garage-dropdown-subhead">
            <span>${txType === 'SCT' ? 'シフト時 0.22秒 の変速ラグ発生' : 'シフト時 0.035秒 の超高速シームレス変速'}</span>
          </div>
          <div class="option-grid-2">
            <button type="button" class="choice-btn ${setup.shiftMode === 'MT' ? 'active' : ''}" data-shift="MT">
              <strong>MT（マニュアル）</strong><small>任意タイミングでシフト操作</small>
            </button>
            <button type="button" class="choice-btn ${setup.shiftMode === 'AT' ? 'active' : ''}" data-shift="AT">
              <strong>AT（オートマチック）</strong><small>回転数に応じて自動変速</small>
            </button>
          </div>`;

      case 'gearCount':
        return `
          <div class="option-grid-5">
            ${[4, 5, 6, 7, 8]
              .map(
                (n) => `
              <button type="button" class="choice-btn ${n === setup.gearCount ? 'active' : ''}" data-gearcount="${n}">
                <strong>${n} 速</strong>
              </button>`
              )
              .join('')}
          </div>`;

      case 'gearRatios': {
        const ratioScale = engine.gearRatioScale ?? 1.0;
        if (isCvt) {
          const txSpec = getTransmissionById('CVT');
          const cvtTopKmh = Math.round(
            ((setup.revLimit / ((txSpec.minRatio || 0.58) * setup.finalDrive * ratioScale)) * 2 * Math.PI * vSpec.wheelRadius * 60) / 1000
          );
          return `
            <div class="garage-dropdown-subhead">
              <span>CVT 無段変速ファイナル調整</span>
              <strong id="val-cvt-top">理論最高速: ${cvtTopKmh} km/h</strong>
            </div>
            <div class="slider-row">
              <span>ファイナルギア比</span>
              <input type="range" id="sl-final" min="0.70" max="6.00" step="0.05" value="${setup.finalDrive.toFixed(2)}" />
              <span class="slider-val" id="val-final">${setup.finalDrive.toFixed(2)}</span>
            </div>`;
        }
        return `
          <div class="garage-dropdown-subhead">
            <span>各ギア右側にレブリミット時の理論最高速 (km/h) を表示</span>
            <button type="button" id="btn-gear-supersonic" class="gt-btn-sm" style="padding:3px 9px;font-size:0.74rem;">⚡ 超音速ワイド比 (1500+ km/h)</button>
          </div>
          ${setup.gearRatios
            .slice(0, setup.gearCount)
            .map((ratio, i) => {
              const kmh = Math.round(
                ((setup.revLimit / (ratio * setup.finalDrive * ratioScale)) * 2 * Math.PI * vSpec.wheelRadius * 60) / 1000
              );
              return `
              <div class="slider-row">
                <span>${i + 1} 速ギア比</span>
                <input type="range" id="sl-gear-${i}" min="0.18" max="5.50" step="0.01" value="${ratio.toFixed(2)}" />
                <span class="slider-val" id="val-gear-${i}">${ratio.toFixed(2)} (${kmh})</span>
              </div>`;
            })
            .join('')}
          <div class="slider-row" style="border-top:1px solid rgba(255,255,255,0.1);margin-top:4px;padding-top:8px;">
            <span>ファイナルギア比</span>
            <input type="range" id="sl-final" min="0.70" max="6.00" step="0.05" value="${setup.finalDrive.toFixed(2)}" />
            <span class="slider-val" id="val-final">${setup.finalDrive.toFixed(2)}</span>
          </div>`;
      }

      case 'tcs':
        return `
          <div class="garage-dropdown-subhead">
            <span>走行中もキー操作 (初期: T) で即時切替可能</span>
          </div>
          <div class="option-grid-6">
            ${TCS_LEVELS.map(
              (t) => `
              <button type="button" class="choice-btn ${t.level === (setup.tcsLevel ?? 2) ? 'active' : ''}" data-tcs="${t.level}">
                <strong>${t.label}</strong>
                <small>${t.short}</small>
              </button>`
            ).join('')}
          </div>`;

      case 'engineLayout':
        return `
          <div class="option-grid-3">
            ${ENGINE_LAYOUTS.map(
              (l) => `
              <button type="button" class="choice-btn ${l.id === setup.engineLayout ? 'active' : ''}" data-layout="${l.id}">
                <strong>${l.name}</strong>
                <small>前後配分 ${Math.round(l.frontWeightRatio * 100)}:${100 - Math.round(l.frontWeightRatio * 100)}</small>
              </button>`
            ).join('')}
          </div>`;

      case 'engineType': {
        const activeTab = this.engineCategoryTab || (engine.category === 'real' ? 'real' : 'general');
        const tabBarHtml = `
          <div class="engine-category-tabs">
            ${ENGINE_CATEGORIES.map((catSpec) => {
              const count = catSpec.id === 'real' ? REAL_ENGINE_TYPES.length : GENERAL_ENGINE_TYPES.length;
              const isActive = activeTab === catSpec.id;
              return `
                <button type="button" class="engine-cat-tab ${isActive ? 'active' : ''} ${catSpec.id === 'real' ? 'is-real' : ''}" data-engine-cat="${catSpec.id}">
                  <strong>${catSpec.name}</strong>
                  <span>${catSpec.label} (${count})</span>
                </button>`;
            }).join('')}
          </div>`;

        if (activeTab === 'real') {
          return `
            ${tabBarHtml}
            <div class="garage-dropdown-subhead">
              <span>実車スペックを自動適用・選択後も全項目を自由にチューニング可能</span>
              ${
                engine.category === 'real'
                  ? `<button type="button" id="btn-engine-stock-restore" class="gt-btn-sm" style="padding:3px 9px;font-size:0.74rem;">↺ 実車純正スペックに戻す</button>`
                  : `<strong>${REAL_ENGINE_TYPES.length} 基収録</strong>`
              }
            </div>
            <div class="option-grid-2 real-engine-grid">
              ${REAL_ENGINE_TYPES.map((e) => {
                const stockPatch = getEngineSelectionPatch(e.id);
                const stockDyno = computeEngineDynoCurve({ ...setup, ...stockPatch }, 80);
                const aspBadge =
                  stockPatch.aspiration === 'NA'
                    ? 'NA'
                    : `${stockPatch.aspiration} ${Number(stockPatch.boostBar || 0).toFixed(2)} bar`;
                return `
                <button type="button" class="choice-btn real-engine-card ${e.id === setup.engineTypeId ? 'active' : ''}" data-engine="${e.id}">
                  <div class="real-engine-card-top">
                    <span class="real-engine-maker">${e.manufacturer}</span>
                    <span class="real-engine-asp">${aspBadge}</span>
                  </div>
                  <strong>[${e.id}] ${e.name}</strong>
                  <div class="real-engine-vehicle">${e.vehicleModel}</div>
                  <div class="real-engine-stats">
                    <span>${(e.totalDispCC / 1000).toFixed(2)}L</span>
                    <span>${Math.round(stockDyno.peakPowerPS).toLocaleString()} PS @ ${stockDyno.peakPowerRpm.toLocaleString()}</span>
                    <span>${stockDyno.peakTorqueKgfm.toFixed(1)} kgf･m</span>
                    <span>REV ${e.defaultRevLimit.toLocaleString()}</span>
                  </div>
                  <small class="real-engine-desc">${e.summary}</small>
                </button>`;
              }).join('')}
            </div>`;
        }

        return `
          ${tabBarHtml}
          <div class="garage-dropdown-subhead">
            <span>気筒配列別の汎用ベースエンジン (${GENERAL_ENGINE_TYPES.length}種類)</span>
          </div>
          <div class="option-grid-3">
            ${GENERAL_ENGINE_TYPES.map(
              (e) => `
              <button type="button" class="choice-btn ${e.id === setup.engineTypeId ? 'active' : ''}" data-engine="${e.id}">
                <strong>[${e.id}] ${e.name}</strong>
                <small>標準 ${e.dispPerCyl}cc/気筒 (${(e.totalDispCC / 1000).toFixed(2)}L) · 上限 ${e.maxRevLimit.toLocaleString()} rpm</small>
              </button>`
            ).join('')}
          </div>`;
      }

      case 'dispPerCyl': {
        const minDisp = engine.minDispPerCyl ?? DISP_PER_CYL_MIN;
        const maxDisp = engine.maxDispPerCyl ?? DISP_PER_CYL_MAX;
        const dispStep = engine.category === 'real' ? 1 : 10;
        return `
          <div class="garage-dropdown-subhead">
            <span>小排気量ほど高回転型 / 大排気量ほど大トルク型に変化</span>
            <strong id="garage-disp-preview">総排気量 ${(engine.totalDispCC / 1000).toFixed(2)}L · 上限 ${engine.maxRevLimit.toLocaleString()}rpm / ${engine.maxTorqueLimit.toLocaleString()}kgf･m</strong>
          </div>
          <div class="slider-row">
            <span>1気筒当たり排気量 (${engine.cylinders}気筒)</span>
            <input type="range" id="sl-disp-cyl" min="${minDisp}" max="${maxDisp}" step="${dispStep}" value="${engine.dispPerCyl}" />
            <span class="slider-val" id="val-disp-cyl">${engine.dispPerCyl.toLocaleString()} cc</span>
          </div>`;
      }

      case 'aspiration': {
        const asp = setup.aspiration || 'NA';
        const turboType = setup.turboType || 'mid';
        const chargerCount = getChargerCount(setup);
        const maxBoostBar = getMaxBoostBar(asp, turboType);
        const curBoostBar = asp === 'NA' ? 0 : Math.min(maxBoostBar, Math.max(0.2, setup.boostBar ?? getDefaultBoostBar(asp, turboType)));
        const boostStep = maxBoostBar > 3.0 ? '0.10' : '0.05';
        return `
          <div class="option-grid-3">
            ${ASPIRATION_TYPES.map(
              (a) => `
              <button type="button" class="choice-btn ${a.id === asp ? 'active' : ''}" data-aspiration="${a.id}">
                <strong>${a.name}</strong>
                <small>${a.desc}</small>
              </button>`
            ).join('')}
          </div>
          ${
            asp === 'TB'
              ? `
            <div class="garage-dropdown-subhead" style="margin-top:4px;">
              <span>ターボチャージャー特性</span>
              <strong>低 1.2 / 中 2.0 / 高 3.0 / 超高回転 10.0 bar</strong>
            </div>
            <div class="option-grid-2">
              ${TURBO_TYPES.map(
                (t) => `
                <button type="button" class="choice-btn ${t.id === turboType ? 'active' : ''}" data-turbotype="${t.id}">
                  <strong>${t.name}</strong>
                  <small>${t.desc}</small>
                </button>`
              ).join('')}
            </div>`
              : ''
          }
          ${
            asp !== 'NA'
              ? `
            <div class="garage-dropdown-subhead" style="margin-top:4px;">
              <span>過給器搭載数（1基〜4基）</span>
              <strong>多基化でスプール応答・高回転充填効率アップ</strong>
            </div>
            <div class="option-grid-4">
              ${CHARGER_COUNTS.map(
                (c) => `
                <button type="button" class="choice-btn ${c.count === chargerCount ? 'active' : ''}" data-chargercount="${c.count}">
                  <strong>${c.name}</strong>
                  <small>${c.desc}</small>
                </button>`
              ).join('')}
            </div>
            <div class="slider-row" style="border-top:1px solid rgba(255,255,255,0.08);padding-top:8px;">
              <span>ブースト圧 (上限 ${maxBoostBar.toFixed(2)} bar)</span>
              <input type="range" id="sl-boost" min="0.20" max="${maxBoostBar.toFixed(2)}" step="${boostStep}" value="${curBoostBar.toFixed(2)}" />
              <span class="slider-val" id="val-boost">${curBoostBar.toFixed(2)} bar</span>
            </div>`
              : `<div class="aspiration-note">自然吸気（NA）：過給なし（0.00 bar）。ラグゼロのダイレクトなレスポンス。</div>`
          }`;
      }

      case 'revLimit': {
        const minRev = engine.minRevLimit ?? 5000;
        const revStep = engine.revLimitStep ?? 100;
        const revVal = Math.max(minRev, Math.min(setup.revLimit, engine.maxRevLimit));
        return `
          <div class="slider-row">
            <span>レブリミット</span>
            <input type="range" id="sl-revlimit" min="${minRev}" max="${engine.maxRevLimit}" step="${revStep}" value="${revVal}" />
            <span class="slider-val" id="val-revlimit">${revVal.toLocaleString()} rpm</span>
          </div>`;
      }

      case 'maxTorque': {
        const tqStep = engine.torqueStep ?? 1;
        const tqVal = Math.min(Math.max(setup.maxTorque, engine.minTorqueLimit), engine.maxTorqueLimit);
        return `
          <div class="slider-row">
            <span>ベース最大トルク</span>
            <input type="range" id="sl-torque" min="${engine.minTorqueLimit}" max="${engine.maxTorqueLimit}" step="${tqStep}" value="${tqVal}" />
            <span class="slider-val" id="val-torque">${formatTorqueDisplay(tqVal, tqStep)} kgf･m</span>
          </div>`;
      }

      case 'brakePower': {
        const brakePct = Math.round(setup.brakePowerPct ?? 100);
        const calcBrakeNm = (pct) => Math.round(cat.baseMass * (cat.brakeTorquePerKg || 4.4) * (pct / 100));
        return `
          <div class="garage-dropdown-subhead">
            <span>制動力調整 (50%〜200%)</span>
            <strong id="garage-brake-torque-preview">最大制動トルク: ${calcBrakeNm(brakePct).toLocaleString()} N·m</strong>
          </div>
          <div class="slider-row">
            <span>制動力倍率</span>
            <input type="range" id="sl-brake-pct" min="50" max="200" step="5" value="${brakePct}" />
            <span class="slider-val" id="val-brake-pct">${brakePct}%</span>
          </div>`;
      }

      case 'springFreq': {
        const calcNmm = (freq, ratio) => {
          const mCorner = (cat.baseMass * ratio) / 2;
          const kNm = mCorner * (2 * Math.PI * freq) ** 2;
          return (kNm / 1000).toFixed(1);
        };
        return `
          <div class="garage-dropdown-subhead">
            <span>サスペンション固有振動数 (Hz)</span>
            <strong id="garage-spring-rate-preview">算出バネ定数: F ${calcNmm(setup.frontFreqHz, layout.frontWeightRatio)} / R ${calcNmm(setup.rearFreqHz, 1 - layout.frontWeightRatio)} N/mm</strong>
          </div>
          <div class="slider-row">
            <span>フロント固有振動数</span>
            <input type="range" id="sl-freq-f" min="1.2" max="5.5" step="0.1" value="${setup.frontFreqHz.toFixed(1)}" />
            <span class="slider-val" id="val-freq-f">${setup.frontFreqHz.toFixed(1)} Hz</span>
          </div>
          <div class="slider-row">
            <span>リア固有振動数</span>
            <input type="range" id="sl-freq-r" min="1.2" max="5.5" step="0.1" value="${setup.rearFreqHz.toFixed(1)}" />
            <span class="slider-val" id="val-freq-r">${setup.rearFreqHz.toFixed(1)} Hz</span>
          </div>`;
      }

      case 'toe':
        return `
          <div class="slider-row">
            <span>フロント トー角 (-OUT / +IN)</span>
            <input type="range" id="sl-toe-f" min="-1.00" max="1.00" step="0.05" value="${setup.frontToeDeg.toFixed(2)}" />
            <span class="slider-val" id="val-toe-f">${setup.frontToeDeg >= 0 ? '+' : ''}${setup.frontToeDeg.toFixed(2)}°</span>
          </div>
          <div class="slider-row">
            <span>リア トー角 (-OUT / +IN)</span>
            <input type="range" id="sl-toe-r" min="-1.00" max="1.00" step="0.05" value="${setup.rearToeDeg.toFixed(2)}" />
            <span class="slider-val" id="val-toe-r">${setup.rearToeDeg >= 0 ? '+' : ''}${setup.rearToeDeg.toFixed(2)}°</span>
          </div>`;

      case 'camber':
        return `
          <div class="slider-row">
            <span>フロント キャンバー角</span>
            <input type="range" id="sl-cam-f" min="-6.0" max="1.0" step="0.1" value="${setup.frontCamberDeg.toFixed(1)}" />
            <span class="slider-val" id="val-cam-f">${setup.frontCamberDeg.toFixed(1)}°</span>
          </div>
          <div class="slider-row">
            <span>リア キャンバー角</span>
            <input type="range" id="sl-cam-r" min="-6.0" max="1.0" step="0.1" value="${setup.rearCamberDeg.toFixed(1)}" />
            <span class="slider-val" id="val-cam-r">${setup.rearCamberDeg.toFixed(1)}°</span>
          </div>`;

      default:
        return '';
    }
  }

  _setItemValueText(itemId, text) {
    const el = document.getElementById(`item-val-${itemId}`);
    if (el) el.textContent = text;
  }

  _bindSettingEvents(setup) {
    // Toggle inline dropdown on row click
    this.bodyEl.querySelectorAll('[data-toggle-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.toggleItem;
        this.openItemId = this.openItemId === id ? null : id;
        this.render();
      });
    });

    if (!this.openItemId) return;
    const id = this.openItemId;

    if (id === 'category') {
      this.bodyEl.querySelectorAll('[data-category]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.engineCategoryTab = null;
          this.state.selectCategory(btn.dataset.category);
          this.render();
        });
      });
    } else if (id === 'wheel') {
      this.bodyEl.querySelectorAll('[data-wheel]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.state.updateCarSetup({ wheelId: btn.dataset.wheel });
          this.render();
        });
      });
    } else if (id === 'bodyColor') {
      this.bodyEl.querySelectorAll('[data-color]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.state.updateCarSetup({ bodyColor: btn.dataset.color });
          this.render();
        });
      });
      const picker = document.getElementById('garage-custom-color');
      picker?.addEventListener('input', (e) => {
        const hex = e.target.value;
        this.state.updateCarSetup({ bodyColor: hex });
        const el = document.getElementById('item-val-bodyColor');
        if (el) {
          el.innerHTML = `<span class="garage-color-chip" style="background:${hex}"></span><span>${hex.toUpperCase()}</span>`;
        }
        this._updateOverview();
      });
    } else if (id === 'tire') {
      this.bodyEl.querySelectorAll('[data-tire]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.state.updateCarSetup({ tireId: btn.dataset.tire });
          this.render();
        });
      });
    } else if (id === 'downforce') {
      const cat = getCategoryById(setup.categoryId);
      const syncDf = () => {
        const s = this.state.carSetup;
        this._setItemValueText('downforce', `${Math.min(s.downforceFront, cat.maxDownforceSetting)} / ${Math.min(s.downforceRear, cat.maxDownforceSetting)}`);
        this._updateOverview();
      };
      this._bindSlider('sl-df-f', 'val-df-f', (v) => { this.state.updateCarSetup({ downforceFront: Number(v) }); syncDf(); });
      this._bindSlider('sl-df-r', 'val-df-r', (v) => { this.state.updateCarSetup({ downforceRear: Number(v) }); syncDf(); });
    } else if (id === 'drivetrain') {
      this.bodyEl.querySelectorAll('[data-drive]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.state.updateCarSetup({ drivetrain: btn.dataset.drive });
          this.render();
        });
      });
    } else if (id === 'transmission') {
      this.bodyEl.querySelectorAll('[data-txtype]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextTx = btn.dataset.txtype;
          const patch = { transmissionType: nextTx };
          if (nextTx === 'CVT') patch.shiftMode = 'AT';
          this.state.updateCarSetup(patch);
          this.render();
        });
      });
    } else if (id === 'shiftMode') {
      this.bodyEl.querySelectorAll('[data-shift]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.state.updateCarSetup({ shiftMode: btn.dataset.shift });
          this.render();
        });
      });
    } else if (id === 'gearCount') {
      this.bodyEl.querySelectorAll('[data-gearcount]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const count = Number(btn.dataset.gearcount);
          this.state.updateCarSetup({ gearCount: count, gearRatios: createDefaultGearRatios(count) });
          this.render();
        });
      });
    } else if (id === 'gearRatios') {
      const updateGearLabels = () => {
        const s = this.state.carSetup;
        const vs = getVehicleVisualSpec(s.categoryId);
        const effEng = getEffectiveEngineSpec(s);
        const ratioScale = effEng.gearRatioScale ?? 1.0;
        this._setItemValueText('gearRatios', `Final ${s.finalDrive.toFixed(2)}`);
        if (s.transmissionType === 'CVT') {
          const elCvt = document.getElementById('val-cvt-top');
          if (elCvt) {
            const minR = getTransmissionById('CVT').minRatio || 0.58;
            const kmh = Math.round(((s.revLimit / (minR * s.finalDrive * ratioScale)) * 2 * Math.PI * vs.wheelRadius * 60) / 1000);
            elCvt.textContent = `理論最高速: ${kmh} km/h`;
          }
          return;
        }
        for (let i = 0; i < s.gearCount; i++) {
          const ratio = s.gearRatios[i];
          const kmh = Math.round(((s.revLimit / (ratio * s.finalDrive * ratioScale)) * 2 * Math.PI * vs.wheelRadius * 60) / 1000);
          const el = document.getElementById(`val-gear-${i}`);
          if (el) el.textContent = `${ratio.toFixed(2)} (${kmh})`;
        }
      };

      if (setup.transmissionType !== 'CVT') {
        const superBtn = document.getElementById('btn-gear-supersonic');
        superBtn?.addEventListener('click', () => {
          const s = this.state.carSetup;
          const vs = getVehicleVisualSpec(s.categoryId);
          const effEng = getEffectiveEngineSpec(s);
          const ratioScale = effEng.gearRatioScale ?? 1.0;
          // Target ~1850 km/h top gear even on low-RPM engines using wide geometric progression
          const targetTopKmh = 1850;
          const desiredTopTotal = Math.max(
            0.16,
            Math.min(0.65, (s.revLimit * 2 * Math.PI * vs.wheelRadius * 60) / (targetTopKmh * 1000 * ratioScale))
          );
          const finalDrive = Math.round(Math.max(0.75, Math.min(2.20, desiredTopTotal / 0.24)) * 20) / 20;
          const topRatio = Math.max(0.18, Math.min(0.95, desiredTopTotal / finalDrive));
          const firstRatio = Math.min(4.2, Math.max(2.4, topRatio * 9.5));
          const n = s.gearCount;
          const ratios = [];
          for (let i = 0; i < n; i++) {
            const t = n > 1 ? i / (n - 1) : 1;
            const r = firstRatio * Math.pow(topRatio / firstRatio, t);
            ratios.push(Math.round(Math.max(0.18, Math.min(5.5, r)) * 100) / 100);
          }
          this.state.updateCarSetup({ finalDrive, gearRatios: ratios });
          this.render();
        });

        for (let i = 0; i < setup.gearCount; i++) {
          this._bindSlider(
            `sl-gear-${i}`,
            `val-gear-${i}`,
            (v) => {
              const ratios = [...this.state.carSetup.gearRatios];
              ratios[i] = Number(v);
              this.state.updateCarSetup({ gearRatios: ratios });
              updateGearLabels();
            },
            (v) => Number(v).toFixed(2)
          );
        }
      }
      this._bindSlider(
        'sl-final',
        'val-final',
        (v) => {
          this.state.updateCarSetup({ finalDrive: Number(v) });
          updateGearLabels();
        },
        (v) => Number(v).toFixed(2)
      );
    } else if (id === 'tcs') {
      this.bodyEl.querySelectorAll('[data-tcs]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.state.updateCarSetup({ tcsLevel: Number(btn.dataset.tcs) });
          this.render();
        });
      });
    } else if (id === 'engineLayout') {
      this.bodyEl.querySelectorAll('[data-layout]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.state.updateCarSetup({ engineLayout: btn.dataset.layout });
          this.render();
        });
      });
    } else if (id === 'engineType') {
      this.bodyEl.querySelectorAll('[data-engine-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.engineCategoryTab = btn.dataset.engineCat === 'real' ? 'real' : 'general';
          this.render();
        });
      });
      this.bodyEl.querySelectorAll('[data-engine]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextEng = getEngineById(btn.dataset.engine);
          this.engineCategoryTab = nextEng.category === 'real' ? 'real' : 'general';
          this.state.updateCarSetup(getEngineSelectionPatch(nextEng.id));
          this.render();
        });
      });
      const restoreBtn = document.getElementById('btn-engine-stock-restore');
      restoreBtn?.addEventListener('click', () => {
        this.state.updateCarSetup(getEngineSelectionPatch(this.state.carSetup.engineTypeId));
        this.render();
      });
    } else if (id === 'dispPerCyl') {
      this._bindSlider(
        'sl-disp-cyl',
        'val-disp-cyl',
        (v) => {
          const nextDisp = Math.round(Number(v));
          const cur = this.state.carSetup;
          const prevSpec = getEffectiveEngineSpec(cur);
          const nextSpec = getEffectiveEngineSpec(cur.engineTypeId, nextDisp);
          // Scale current torque proportionally with displacement while keeping revLimit cleanly within new ceiling
          const tqRatio = prevSpec.maxTorqueLimit > 0 ? cur.maxTorque / prevSpec.maxTorqueLimit : 0.68;
          const nextTorque = Math.round(
            Math.max(nextSpec.minTorqueLimit, Math.min(nextSpec.maxTorqueLimit, nextSpec.maxTorqueLimit * tqRatio))
          );
          const revRatio = prevSpec.maxRevLimit > 0 ? cur.revLimit / prevSpec.maxRevLimit : 0.85;
          const minRev = nextSpec.minRevLimit ?? 5000;
          const revStep = nextSpec.revLimitStep ?? 100;
          const nextRev = Math.round(
            Math.max(minRev, Math.min(nextSpec.maxRevLimit, nextSpec.maxRevLimit * revRatio)) / revStep
          ) * revStep;

          this.state.updateCarSetup({
            dispPerCyl: nextDisp,
            revLimit: nextRev,
            maxTorque: nextTorque,
          });
          const s = this.state.carSetup;
          const eff = getEffectiveEngineSpec(s);
          const prevEl = document.getElementById('garage-disp-preview');
          if (prevEl) {
            prevEl.textContent = `総排気量 ${(eff.totalDispCC / 1000).toFixed(2)}L · 上限 ${eff.maxRevLimit.toLocaleString()}rpm / ${eff.maxTorqueLimit.toLocaleString()}kgf･m`;
          }
          this._setItemValueText('dispPerCyl', `${eff.dispPerCyl.toLocaleString()} cc (${(eff.totalDispCC / 1000).toFixed(2)} L)`);
          this._setItemValueText('revLimit', `${s.revLimit.toLocaleString()} rpm`);
          this._setItemValueText('maxTorque', `${formatTorqueDisplay(s.maxTorque, eff.torqueStep)} kgf･m`);
          this._updateOverview();
        },
        (v) => `${Math.round(Number(v)).toLocaleString()} cc`
      );
    } else if (id === 'aspiration') {
      this.bodyEl.querySelectorAll('[data-aspiration]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextAsp = btn.dataset.aspiration;
          const curTurbo = this.state.carSetup.turboType || 'mid';
          const nextBoost = nextAsp === 'NA' ? 0 : getDefaultBoostBar(nextAsp, curTurbo);
          this.state.updateCarSetup({ aspiration: nextAsp, boostBar: nextBoost });
          this.render();
        });
      });
      this.bodyEl.querySelectorAll('[data-turbotype]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextTurbo = btn.dataset.turbotype;
          const tbSpec = getTurboById(nextTurbo);
          const curBoost = this.state.carSetup.boostBar || tbSpec.defaultBoostBar;
          const nextBoost = Math.min(tbSpec.maxBoostBar, Math.max(0.2, Math.min(curBoost, tbSpec.maxBoostBar)));
          this.state.updateCarSetup({
            aspiration: 'TB',
            turboType: nextTurbo,
            boostBar: Math.round((curBoost > tbSpec.maxBoostBar ? tbSpec.maxBoostBar : tbSpec.defaultBoostBar) * 20) / 20 || nextBoost,
          });
          this.render();
        });
      });
      this.bodyEl.querySelectorAll('[data-chargercount]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const count = Math.max(1, Math.min(4, Number(btn.dataset.chargercount) || 1));
          this.state.updateCarSetup({ chargerCount: count });
          this.render();
        });
      });
      if ((setup.aspiration || 'NA') !== 'NA') {
        this._bindSlider(
          'sl-boost',
          'val-boost',
          (v) => {
            const val = Number(v);
            this.state.updateCarSetup({ boostBar: val });
            const s = this.state.carSetup;
            const cCount = getChargerCount(s);
            const label =
              s.aspiration === 'SC'
                ? `SC (${cCount}基) · ${val.toFixed(2)} bar`
                : `TB (${getTurboById(s.turboType).name.replace('ターボ', '')} ×${cCount}) · ${val.toFixed(2)} bar`;
            this._setItemValueText('aspiration', label);
            this._updateOverview();
          },
          (v) => `${Number(v).toFixed(2)} bar`
        );
      }
    } else if (id === 'revLimit') {
      this._bindSlider(
        'sl-revlimit',
        'val-revlimit',
        (v) => {
          const val = Number(v);
          this.state.updateCarSetup({ revLimit: val });
          this._setItemValueText('revLimit', `${val.toLocaleString()} rpm`);
          this._updateOverview();
        },
        (v) => `${Number(v).toLocaleString()} rpm`
      );
    } else if (id === 'maxTorque') {
      const curEff = getEffectiveEngineSpec(setup);
      const tqStep = curEff.torqueStep ?? 1;
      this._bindSlider(
        'sl-torque',
        'val-torque',
        (v) => {
          const val = Number(v);
          this.state.updateCarSetup({ maxTorque: val });
          this._setItemValueText('maxTorque', `${formatTorqueDisplay(val, tqStep)} kgf･m`);
          this._updateOverview();
        },
        (v) => `${formatTorqueDisplay(Number(v), tqStep)} kgf･m`
      );
    } else if (id === 'brakePower') {
      const cat = getCategoryById(setup.categoryId);
      const calcBrakeNm = (pct) => Math.round(cat.baseMass * (cat.brakeTorquePerKg || 4.4) * (pct / 100));
      this._bindSlider(
        'sl-brake-pct',
        'val-brake-pct',
        (v) => {
          const pct = Math.round(Number(v));
          this.state.updateCarSetup({ brakePowerPct: pct });
          const el = document.getElementById('garage-brake-torque-preview');
          if (el) el.textContent = `最大制動トルク: ${calcBrakeNm(pct).toLocaleString()} N·m`;
          this._setItemValueText('brakePower', `${pct}%`);
          this._updateOverview();
        },
        (v) => `${Math.round(Number(v))}%`
      );
    } else if (id === 'springFreq') {
      const cat = getCategoryById(setup.categoryId);
      const layout = ENGINE_LAYOUTS.find((l) => l.id === setup.engineLayout) || ENGINE_LAYOUTS[0];
      const calcNmm = (freq, ratio) => {
        const mCorner = (cat.baseMass * ratio) / 2;
        const kNm = mCorner * (2 * Math.PI * freq) ** 2;
        return (kNm / 1000).toFixed(1);
      };
      const syncSpring = () => {
        const s = this.state.carSetup;
        const el = document.getElementById('garage-spring-rate-preview');
        if (el) {
          el.textContent = `算出バネ定数: F ${calcNmm(s.frontFreqHz, layout.frontWeightRatio)} / R ${calcNmm(s.rearFreqHz, 1 - layout.frontWeightRatio)} N/mm`;
        }
        this._setItemValueText('springFreq', `${s.frontFreqHz.toFixed(1)}Hz / ${s.rearFreqHz.toFixed(1)}Hz`);
        this._updateOverview();
      };
      this._bindSlider('sl-freq-f', 'val-freq-f', (v) => { this.state.updateCarSetup({ frontFreqHz: Number(v) }); syncSpring(); }, (v) => `${Number(v).toFixed(1)} Hz`);
      this._bindSlider('sl-freq-r', 'val-freq-r', (v) => { this.state.updateCarSetup({ rearFreqHz: Number(v) }); syncSpring(); }, (v) => `${Number(v).toFixed(1)} Hz`);
    } else if (id === 'toe') {
      const fmtToe = (deg) => `${deg >= 0 ? '+' : ''}${deg.toFixed(2)}°`;
      const syncToe = () => {
        const s = this.state.carSetup;
        this._setItemValueText('toe', `${fmtToe(s.frontToeDeg)} / ${fmtToe(s.rearToeDeg)}`);
        this._updateOverview();
      };
      this._bindSlider('sl-toe-f', 'val-toe-f', (v) => { this.state.updateCarSetup({ frontToeDeg: Number(v) }); syncToe(); }, (v) => fmtToe(Number(v)));
      this._bindSlider('sl-toe-r', 'val-toe-r', (v) => { this.state.updateCarSetup({ rearToeDeg: Number(v) }); syncToe(); }, (v) => fmtToe(Number(v)));
    } else if (id === 'camber') {
      const syncCam = () => {
        const s = this.state.carSetup;
        this._setItemValueText('camber', `${s.frontCamberDeg.toFixed(1)}° / ${s.rearCamberDeg.toFixed(1)}°`);
        this._updateOverview();
      };
      this._bindSlider('sl-cam-f', 'val-cam-f', (v) => { this.state.updateCarSetup({ frontCamberDeg: Number(v) }); syncCam(); }, (v) => `${Number(v).toFixed(1)}°`);
      this._bindSlider('sl-cam-r', 'val-cam-r', (v) => { this.state.updateCarSetup({ rearCamberDeg: Number(v) }); syncCam(); }, (v) => `${Number(v).toFixed(1)}°`);
    }
  }

  _bindSlider(sliderId, valId, onChange, formatter = (v) => v) {
    const sl = document.getElementById(sliderId);
    const val = document.getElementById(valId);
    if (!sl || !val) return;
    sl.addEventListener('input', (e) => {
      val.textContent = formatter(e.target.value);
      onChange(e.target.value);
    });
  }

  // ==================== OVERVIEW BOTTOM: ENGINE DYNO CHART ====================
  _drawEngineDynoChart(setup, dyno) {
    const canvas = document.getElementById('garage-dyno-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = canvas.clientWidth || 360;
    const cssH = canvas.clientHeight || 162;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const W = cssW;
    const H = cssH;
    const padL = 36;
    const padR = 38;
    const padT = 18;
    const padB = 22;
    const plotW = Math.max(80, W - padL - padR);
    const plotH = Math.max(60, H - padT - padB);

    ctx.clearRect(0, 0, W, H);

    const minRpm = dyno.minRpm;
    const maxRpm = dyno.maxRpm;
    const rpmSpan = Math.max(20, maxRpm - minRpm);

    const niceCeil = (val) => {
      if (val <= 10) return 10;
      const mag = Math.pow(10, Math.floor(Math.log10(val)));
      const norm = val / mag;
      const step = norm <= 1.2 ? 1.2 : norm <= 1.5 ? 1.5 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 3 ? 3 : norm <= 4 ? 4 : norm <= 5 ? 5 : norm <= 6 ? 6 : norm <= 8 ? 8 : 10;
      return Math.ceil((val * 1.12) / (mag * (step / 4))) * (mag * (step / 4));
    };

    const maxPsAxis = niceCeil(Math.max(50, dyno.peakPowerPS));
    const maxTqAxis = niceCeil(Math.max(15, dyno.peakTorqueKgfm));

    const toX = (rpm) => padL + ((rpm - minRpm) / rpmSpan) * plotW;
    const toYPs = (ps) => padT + plotH - (ps / maxPsAxis) * plotH;
    const toYTq = (tq) => padT + plotH - (tq / maxTqAxis) * plotH;

    // Background plot area
    ctx.fillStyle = 'rgba(13, 20, 34, 0.85)';
    ctx.fillRect(padL, padT, plotW, plotH);

    // Horizontal grid lines + Left (PS) & Right (kgf·m) axis labels
    ctx.font = '600 9.5px Rajdhani, Inter, sans-serif';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padT + (plotH * i) / 4;
      ctx.strokeStyle = i === 4 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();

      const psVal = Math.round(maxPsAxis * (1 - i / 4));
      const tqVal = maxTqAxis * (1 - i / 4);
      const fmtAxis = (v) => (v >= 10000 ? `${Math.round(v / 1000)}k` : `${Math.round(v)}`);
      ctx.fillStyle = '#38bdf8';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(fmtAxis(psVal), padL - 4, y);

      ctx.fillStyle = '#fbbf24';
      ctx.textAlign = 'left';
      ctx.fillText(tqVal >= 10000 ? `${Math.round(tqVal / 1000)}k` : tqVal >= 100 ? `${Math.round(tqVal)}` : tqVal.toFixed(0), padL + plotW + 4, y);
    }

    // Axis titles
    ctx.font = '700 9px Inter, Noto Sans JP, sans-serif';
    ctx.fillStyle = '#38bdf8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('PS', 4, 3);

    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'right';
    ctx.fillText('kgf･m', W - 4, 3);

    // Vertical RPM grid ticks
    const isLowRpmChart = maxRpm <= 800;
    const rpmStep = isLowRpmChart
      ? (rpmSpan <= 60 ? 10 : rpmSpan <= 160 ? 20 : 50)
      : (rpmSpan > 8000 ? 2000 : 1000);
    const firstTick = Math.ceil(minRpm / rpmStep) * rpmStep;
    ctx.font = '600 9.5px Rajdhani, Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let r = firstTick; r <= maxRpm; r += rpmStep) {
      const x = toX(r);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();

      ctx.fillStyle = 'rgba(210, 224, 245, 0.72)';
      ctx.fillText(isLowRpmChart ? `${r}` : `${(r / 1000).toFixed(0)}k`, x, padT + plotH + 4);
    }

    // Redline marker on right border
    ctx.strokeStyle = 'rgba(230, 25, 46, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padL + plotW, padT);
    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.stroke();

    const pts = dyno.points;
    if (pts.length < 2) return;

    // Subtle gradient fill under Horsepower curve
    const gradPs = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    gradPs.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
    gradPs.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
    ctx.beginPath();
    ctx.moveTo(toX(pts[0].rpm), padT + plotH);
    for (const p of pts) ctx.lineTo(toX(p.rpm), toYPs(p.powerPS));
    ctx.lineTo(toX(pts[pts.length - 1].rpm), padT + plotH);
    ctx.closePath();
    ctx.fillStyle = gradPs;
    ctx.fill();

    // Torque curve (Amber)
    ctx.beginPath();
    pts.forEach((p, idx) => {
      const x = toX(p.rpm);
      const y = toYTq(p.torqueKgfm);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Horsepower curve (Cyan)
    ctx.beginPath();
    pts.forEach((p, idx) => {
      const x = toX(p.rpm);
      const y = toYPs(p.powerPS);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Compact peak dots & markers
    const drawPeakDot = (rpm, yPos, color) => {
      const x = toX(rpm);
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, yPos);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(x, yPos, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#090e1a';
      ctx.stroke();
    };

    drawPeakDot(dyno.peakTorqueRpm, toYTq(dyno.peakTorqueKgfm), '#fbbf24');
    drawPeakDot(dyno.peakPowerRpm, toYPs(dyno.peakPowerPS), '#38bdf8');
  }
}
