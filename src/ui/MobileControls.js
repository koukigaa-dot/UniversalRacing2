import { MOBILE_CONTROL_ITEMS } from '../config/keybinds.js';

/**
 * Multi-Touch Mobile Driving Controls Overlay & Interactive Drag-to-Reposition Layout Editor.
 * - Tracks simultaneous multi-finger pointer events per button (`pointerId` map)
 * - Positions every button from `input.mobileConfig.positions` (percentage viewport coordinates)
 * - Automatically switches steer buttons to a live Gyro Tilt Indicator + Neutral Calibrate button when Gyro is ON
 * - Provides fullscreen drag-and-drop layout editing so players can freely customize button placement
 */
export class MobileControls {
  constructor(inputManager, onToast = null, onToggleFullscreen = null) {
    this.input = inputManager;
    this.onToast = onToast;
    this.onToggleFullscreen = onToggleFullscreen;

    this.overlay = document.getElementById('mobile-controls-overlay');
    this.editBanner = document.getElementById('mobile-edit-banner');
    this.gyroBar = document.getElementById('mobile-gyro-bar');
    this.gyroDot = document.getElementById('mobile-gyro-dot');

    this.drivingVisible = false;
    this.editMode = false;
    this.onExitEditMode = null;

    this.buttonEls = new Map();
    this.activePointers = new Map(); // pointerId -> actionId
    this.dragState = null;

    this._buildControls();
    this._bindQuickActions();
    this._bindEditBanner();
    this.applyConfig();

    this.input.onAction('mobileConfigChanged', () => this.applyConfig());
  }

  _buildControls() {
    if (!this.overlay) return;
    const layer = document.getElementById('mobile-buttons-layer');
    if (!layer) return;
    layer.innerHTML = '';

    for (const item of MOBILE_CONTROL_ITEMS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mob-btn mob-kind-${item.kind}`;
      btn.dataset.controlId = item.id;
      btn.innerHTML = `<span class="mob-btn-main">${item.label}</span><span class="mob-btn-sub">${item.title}</span>`;

      btn.addEventListener('pointerdown', (e) => this._onButtonPointerDown(e, item.id, btn));
      btn.addEventListener('pointermove', (e) => this._onButtonPointerMove(e, item.id, btn));
      btn.addEventListener('pointerup', (e) => this._onButtonPointerUp(e, item.id, btn));
      btn.addEventListener('pointercancel', (e) => this._onButtonPointerUp(e, item.id, btn));
      btn.addEventListener('contextmenu', (e) => e.preventDefault());

      layer.appendChild(btn);
      this.buttonEls.set(item.id, btn);
    }
  }

  _bindQuickActions() {
    const quickIds = [
      ['mob-act-pause', 'pause'],
      ['mob-act-garage', 'garage'],
      ['mob-act-camera', 'camera'],
      ['mob-act-tcs', 'tcs'],
      ['mob-act-respawn', 'respawn'],
    ];
    for (const [elId, actionId] of quickIds) {
      const el = document.getElementById(elId);
      if (!el) continue;
      el.addEventListener('pointerdown', (e) => {
        if (this.editMode) return;
        e.preventDefault();
        e.stopPropagation();
        this.input.triggerOneShotAction(actionId);
      });
    }

    const fsBtn = document.getElementById('mob-act-fullscreen');
    if (fsBtn) {
      fsBtn.addEventListener('pointerdown', (e) => {
        if (this.editMode) return;
        e.preventDefault();
        e.stopPropagation();
        this.onToggleFullscreen?.();
      });
    }

    const calBtn = document.getElementById('mob-gyro-calibrate');
    if (calBtn) {
      calBtn.addEventListener('pointerdown', (e) => {
        if (this.editMode) return;
        e.preventDefault();
        e.stopPropagation();
        this.input.calibrateGyro();
        this.onToast?.('ジャイロの中立位置をリセットしました');
      });
    }
  }

  _bindEditBanner() {
    const doneBtn = document.getElementById('btn-mobile-edit-done');
    const resetBtn = document.getElementById('btn-mobile-edit-reset');
    if (doneBtn) {
      doneBtn.addEventListener('click', () => this.exitLayoutEditMode());
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        this.input.applyMobilePreset('standard');
        this.onToast?.('ボタン配置を標準レイアウトに戻しました');
      });
    }
  }

  _onButtonPointerDown(e, controlId, btn) {
    e.preventDefault();
    e.stopPropagation();
    btn.setPointerCapture?.(e.pointerId);

    if (this.editMode) {
      this.dragState = {
        pointerId: e.pointerId,
        controlId,
        btn,
      };
      btn.classList.add('dragging');
      return;
    }

    this.activePointers.set(e.pointerId, controlId);
    btn.classList.add('pressed');
    this.input.setTouchAction(controlId, true);
  }

  _onButtonPointerMove(e, controlId, btn) {
    if (!this.editMode || !this.dragState || this.dragState.pointerId !== e.pointerId) return;
    e.preventDefault();
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const xPct = (e.clientX / w) * 100;
    const yPct = (e.clientY / h) * 100;
    this.input.setMobileControlPosition(controlId, xPct, yPct);
  }

  _onButtonPointerUp(e, controlId, btn) {
    e.preventDefault();
    if (this.editMode) {
      if (this.dragState && this.dragState.pointerId === e.pointerId) {
        btn.classList.remove('dragging');
        this.dragState = null;
      }
      return;
    }

    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.delete(e.pointerId);
    }
    // Only release action if no other finger is still holding the same control
    const stillHeld = Array.from(this.activePointers.values()).includes(controlId);
    if (!stillHeld) {
      btn.classList.remove('pressed');
      this.input.setTouchAction(controlId, false);
    }
  }

  applyConfig() {
    if (!this.overlay) return;
    const cfg = this.input.mobileConfig;

    for (const item of MOBILE_CONTROL_ITEMS) {
      const btn = this.buttonEls.get(item.id);
      if (!btn) continue;
      const pos = cfg.positions[item.id] || { x: 50, y: 75 };
      btn.style.left = `${pos.x}%`;
      btn.style.top = `${pos.y}%`;
      btn.style.opacity = String(this.editMode ? Math.max(0.85, cfg.opacity) : cfg.opacity);
      btn.style.transform = `translate(-50%, -50%) scale(${cfg.buttonScale.toFixed(2)})`;

      // Hide steer L/R buttons during live driving when Gyro Steering is ON (always show in edit mode!)
      const hideForGyro = !this.editMode && cfg.gyroEnabled && item.hideOnGyro;
      btn.classList.toggle('gyro-hidden', hideForGyro);
    }

    if (this.gyroBar) {
      this.gyroBar.classList.toggle('hidden', !cfg.gyroEnabled || this.editMode);
    }

    this._syncVisibility();
  }

  setDrivingVisible(visible) {
    this.drivingVisible = Boolean(visible);
    if (!visible && !this.editMode) {
      this.releaseAllTouches();
    }
    this._syncVisibility();
  }

  enterLayoutEditMode(onExit = null) {
    this.editMode = true;
    this.onExitEditMode = onExit;
    this.releaseAllTouches();
    this.overlay?.classList.add('edit-mode');
    this.editBanner?.classList.remove('hidden');
    this.applyConfig();
  }

  exitLayoutEditMode() {
    if (!this.editMode) return;
    this.editMode = false;
    this.dragState = null;
    this.overlay?.classList.remove('edit-mode');
    this.editBanner?.classList.add('hidden');
    this.applyConfig();
    const cb = this.onExitEditMode;
    this.onExitEditMode = null;
    cb?.();
  }

  releaseAllTouches() {
    this.activePointers.clear();
    for (const btn of this.buttonEls.values()) {
      btn.classList.remove('pressed', 'dragging');
    }
    this.input.clearTouchInputs();
  }

  updateVisuals() {
    if (!this.drivingVisible || this.editMode) return;
    if (this.input.mobileConfig.gyroEnabled && this.gyroDot) {
      const pct = 50 + this.input.gyroSteer * 44;
      this.gyroDot.style.left = `${pct.toFixed(1)}%`;
    }
  }

  _syncVisibility() {
    if (!this.overlay) return;
    const show = this.editMode || (this.drivingVisible && this.input.shouldShowMobileControls());
    this.overlay.classList.toggle('hidden', !show);
  }
}
