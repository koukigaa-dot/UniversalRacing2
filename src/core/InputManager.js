import {
  DEFAULT_GAMEPAD_BINDS,
  DEFAULT_KEYBINDS,
  KEYBIND_ACTIONS,
  MOBILE_CONTROL_ITEMS,
  MOBILE_LAYOUT_PRESETS,
  createDefaultMobileConfig,
  formatGamepadAxis,
  formatGamepadButton,
  formatKeyDisplay,
  matchesBinding,
  readGamepadBindingValue,
} from '../config/keybinds.js';

const KEYBIND_STORAGE_KEY = 'ur2_keybinds_v1';
const GAMEPAD_STORAGE_KEY = 'ur2_gamepad_binds_v1';
const MOBILE_STORAGE_KEY = 'ur2_mobile_config_v1';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export class InputManager {
  constructor() {
    this.bindings = this.loadBindings();
    const gpLoaded = this.loadGamepadConfig();
    this.gamepadBindings = gpLoaded.bindings;
    this.gamepadDeadzone = gpLoaded.deadzone;
    this.mobileConfig = this.loadMobileConfig();

    this.pressedActions = new Set(); // keyboard held actions
    this.touchPressedActions = new Set(); // mobile touch held actions
    this.gamepadPrevPressed = new Set(); // edge-trigger tracking for gamepad one-shot actions
    this.actionCallbacks = new Map();

    // Active rebind listeners
    this.captureCallback = null;
    this.gamepadCapture = null;
    this.connectedGamepadName = null;

    // Mobile Gyroscope state
    this.gyroSupported = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
    this.gyroListening = false;
    this.gyroRawDeg = 0;
    this.gyroZeroDeg = 0;
    this.gyroSteer = 0; // smoothed [-1 .. +1]
    this.gyroHasSignal = false;

    // Smoothed driving inputs combining Keyboard + Gamepad + Touch + Gyro
    this.analog = {
      throttle: 0,
      brake: 0,
      handbrake: 0,
      steer: 0, // -1 (left) to +1 (right)
    };
    this._digitalAnalog = {
      throttle: 0,
      brake: 0,
      handbrake: 0,
      steer: 0,
    };

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onDeviceOrientation = this._onDeviceOrientation.bind(this);
    this._onGamepadConnected = this._onGamepadConnected.bind(this);
    this._onGamepadDisconnected = this._onGamepadDisconnected.bind(this);

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onBlur);
      window.addEventListener('gamepadconnected', this._onGamepadConnected);
      window.addEventListener('gamepaddisconnected', this._onGamepadDisconnected);

      if (this.mobileConfig.gyroEnabled && this.gyroSupported) {
        // Attach listener automatically on Android / non-iOS-gated browsers
        if (typeof DeviceOrientationEvent.requestPermission !== 'function') {
          this._attachGyroListener();
        }
      }
    }
  }

  // ==================== STORAGE: KEYBOARD ====================
  loadBindings() {
    const base = structuredClone(DEFAULT_KEYBINDS);
    try {
      const raw = localStorage.getItem(KEYBIND_STORAGE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      return { ...base, ...parsed };
    } catch {
      return base;
    }
  }

  saveBindings() {
    try {
      localStorage.setItem(KEYBIND_STORAGE_KEY, JSON.stringify(this.bindings));
    } catch {
      // ignore storage errors
    }
  }

  resetToDefaults() {
    this.bindings = structuredClone(DEFAULT_KEYBINDS);
    this.saveBindings();
    this._emit('bindingsChanged', this.bindings);
  }

  getBinding(actionId) {
    return this.bindings[actionId];
  }

  // ==================== STORAGE: GAMEPAD ====================
  loadGamepadConfig() {
    const base = structuredClone(DEFAULT_GAMEPAD_BINDS);
    let deadzone = 0.10;
    try {
      const raw = localStorage.getItem(GAMEPAD_STORAGE_KEY);
      if (!raw) return { bindings: base, deadzone };
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const merged = { ...base, ...(parsed.bindings || parsed) };
        if (Number.isFinite(Number(parsed.deadzone))) {
          deadzone = clamp(Number(parsed.deadzone), 0.02, 0.35);
        }
        return { bindings: merged, deadzone };
      }
    } catch {
      // ignore
    }
    return { bindings: base, deadzone };
  }

  saveGamepadConfig() {
    try {
      localStorage.setItem(
        GAMEPAD_STORAGE_KEY,
        JSON.stringify({ bindings: this.gamepadBindings, deadzone: this.gamepadDeadzone })
      );
    } catch {
      // ignore
    }
  }

  resetGamepadDefaults() {
    this.gamepadBindings = structuredClone(DEFAULT_GAMEPAD_BINDS);
    this.gamepadDeadzone = 0.10;
    this.saveGamepadConfig();
    this._emit('gamepadBindingsChanged', this.gamepadBindings);
  }

  getGamepadBinding(actionId) {
    return this.gamepadBindings[actionId];
  }

  setGamepadDeadzone(dz) {
    this.gamepadDeadzone = clamp(Number(dz) || 0.10, 0.02, 0.35);
    this.saveGamepadConfig();
  }

  // ==================== STORAGE: MOBILE & GYRO ====================
  loadMobileConfig() {
    const def = createDefaultMobileConfig();
    try {
      const raw = localStorage.getItem(MOBILE_STORAGE_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return def;

      const positions = structuredClone(def.positions);
      if (parsed.positions && typeof parsed.positions === 'object') {
        for (const item of MOBILE_CONTROL_ITEMS) {
          const p = parsed.positions[item.id];
          if (p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))) {
            positions[item.id] = {
              x: clamp(Number(p.x), 4, 96),
              y: clamp(Number(p.y), 16, 94),
            };
          }
        }
      }

      const displayMode = ['auto', 'always', 'off'].includes(parsed.displayMode) ? parsed.displayMode : 'auto';
      const presetId = typeof parsed.presetId === 'string' ? parsed.presetId : 'standard';

      return {
        displayMode,
        presetId,
        positions,
        buttonScale: clamp(Number(parsed.buttonScale) || 1.0, 0.75, 1.40),
        opacity: clamp(Number(parsed.opacity) || 0.78, 0.35, 0.95),
        gyroEnabled: Boolean(parsed.gyroEnabled),
        gyroMaxTiltDeg: clamp(Number(parsed.gyroMaxTiltDeg) || 28, 15, 45),
        gyroInvert: Boolean(parsed.gyroInvert),
      };
    } catch {
      return def;
    }
  }

  saveMobileConfig() {
    try {
      localStorage.setItem(MOBILE_STORAGE_KEY, JSON.stringify(this.mobileConfig));
    } catch {
      // ignore
    }
  }

  updateMobileConfig(patch) {
    this.mobileConfig = { ...this.mobileConfig, ...patch };
    if (patch.positions) {
      const nextPos = { ...this.mobileConfig.positions };
      for (const [k, v] of Object.entries(patch.positions)) {
        if (v && Number.isFinite(Number(v.x)) && Number.isFinite(Number(v.y))) {
          nextPos[k] = { x: clamp(Number(v.x), 4, 96), y: clamp(Number(v.y), 16, 94) };
        }
      }
      this.mobileConfig.positions = nextPos;
    }
    this.saveMobileConfig();
    this._emit('mobileConfigChanged', this.mobileConfig);
  }

  applyMobilePreset(presetId) {
    const preset = MOBILE_LAYOUT_PRESETS[presetId] || MOBILE_LAYOUT_PRESETS.standard;
    this.updateMobileConfig({
      presetId: preset.id,
      positions: structuredClone(preset.positions),
    });
  }

  setMobileControlPosition(controlId, xPct, yPct) {
    const nextPositions = {
      ...this.mobileConfig.positions,
      [controlId]: {
        x: Math.round(clamp(xPct, 4, 96) * 10) / 10,
        y: Math.round(clamp(yPct, 16, 94) * 10) / 10,
      },
    };
    this.updateMobileConfig({
      presetId: 'custom',
      positions: nextPositions,
    });
  }

  resetMobileDefaults() {
    this.mobileConfig = createDefaultMobileConfig();
    this.disableGyro();
    this.saveMobileConfig();
    this._emit('mobileConfigChanged', this.mobileConfig);
  }

  isTouchDevice() {
    if (typeof window === 'undefined') return false;
    return (
      'ontouchstart' in window ||
      (navigator.maxTouchPoints || 0) > 0 ||
      Boolean(window.matchMedia?.('(pointer: coarse)').matches)
    );
  }

  shouldShowMobileControls() {
    if (this.mobileConfig.displayMode === 'always') return true;
    if (this.mobileConfig.displayMode === 'off') return false;
    return this.isTouchDevice();
  }

  // ==================== GYROSCOPE STEERING ====================
  async enableGyro() {
    if (!this.gyroSupported) {
      return { ok: false, reason: 'この端末・ブラウザはジャイロセンサーに非対応です' };
    }
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        const result = await DeviceOrientationEvent.requestPermission();
        if (result !== 'granted') {
          return { ok: false, reason: 'ジャイロセンサーのアクセス許可が拒否されました' };
        }
      }
      this._attachGyroListener();
      this.gyroZeroDeg = this.gyroHasSignal ? this.gyroRawDeg : 0;
      this.updateMobileConfig({ gyroEnabled: true });
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err?.message || 'ジャイロ有効化に失敗しました（HTTPS接続が必要な場合があります）' };
    }
  }

  disableGyro() {
    this._detachGyroListener();
    this.gyroSteer = 0;
    if (this.mobileConfig.gyroEnabled) {
      this.updateMobileConfig({ gyroEnabled: false });
    }
  }

  calibrateGyro() {
    this.gyroZeroDeg = this.gyroRawDeg;
    this.gyroSteer = 0;
  }

  _attachGyroListener() {
    if (this.gyroListening || typeof window === 'undefined') return;
    window.addEventListener('deviceorientation', this._onDeviceOrientation, true);
    this.gyroListening = true;
  }

  _detachGyroListener() {
    if (!this.gyroListening || typeof window === 'undefined') return;
    window.removeEventListener('deviceorientation', this._onDeviceOrientation, true);
    this.gyroListening = false;
  }

  _getScreenAngle() {
    if (typeof window === 'undefined') return 0;
    if (window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
      return ((window.screen.orientation.angle % 360) + 360) % 360;
    }
    if (typeof window.orientation === 'number') {
      return ((window.orientation % 360) + 360) % 360;
    }
    return window.innerWidth > window.innerHeight ? 90 : 0;
  }

  /**
   * Computes signed steering tilt degrees from DeviceOrientationEvent accounting for Portrait / Landscape rotation.
   * Positive = Right turn, Negative = Left turn.
   */
  _computeTiltDeg(beta, gamma, screenAngle) {
    const b = typeof beta === 'number' && Number.isFinite(beta) ? beta : 0;
    const g = typeof gamma === 'number' && Number.isFinite(gamma) ? gamma : 0;
    if (screenAngle === 90) return b;      // Landscape-left (top of phone to the left): tilting right increases beta
    if (screenAngle === 270) return -b;    // Landscape-right: mirrored beta
    if (screenAngle === 180) return -g;    // Upside-down portrait
    return g;                              // Standard portrait: tilting right increases gamma
  }

  _onDeviceOrientation(event) {
    if (event.beta === null && event.gamma === null) return;
    const angle = this._getScreenAngle();
    const tiltDeg = this._computeTiltDeg(event.beta, event.gamma, angle);
    if (!this.gyroHasSignal) {
      this.gyroHasSignal = true;
      // Keep neutral at 0° unless user calibrates (portrait/landscape flat hold = 0°)
    }
    this.gyroRawDeg = tiltDeg;
  }

  // ==================== EVENT BUS ====================
  onAction(actionId, callback) {
    if (!this.actionCallbacks.has(actionId)) {
      this.actionCallbacks.set(actionId, new Set());
    }
    this.actionCallbacks.get(actionId).add(callback);
    return () => this.actionCallbacks.get(actionId).delete(callback);
  }

  _emit(actionId, payload) {
    const cbs = this.actionCallbacks.get(actionId);
    if (!cbs) return;
    for (const cb of cbs) cb(payload);
  }

  // ==================== MOBILE TOUCH DIRECT ACTION HOOKS ====================
  setTouchAction(actionId, isDown) {
    const wasDown = this.touchPressedActions.has(actionId);
    if (isDown) {
      this.touchPressedActions.add(actionId);
      if (!wasDown) {
        this._emit(actionId, { down: true, source: 'touch' });
      }
    } else {
      this.touchPressedActions.delete(actionId);
    }
  }

  triggerOneShotAction(actionId) {
    this._emit(actionId, { down: true, source: 'touch' });
  }

  clearTouchInputs() {
    this.touchPressedActions.clear();
  }

  // ==================== REBIND CAPTURE (KEYBOARD & GAMEPAD) ====================
  startRebindCapture(actionId, onDone) {
    this.cancelGamepadRebindCapture();
    this.captureCallback = (event) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === 'Escape') {
        this.captureCallback = null;
        onDone(false, null);
        return;
      }

      if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) {
        return;
      }

      const isAtKey = event.key === '@';
      const newBinding = {
        code: event.code,
        key: event.key,
        label: formatKeyDisplay(event),
        dualAtLayout: isAtKey,
      };

      this.bindings[actionId] = newBinding;
      this.saveBindings();
      this.captureCallback = null;
      this._emit('bindingsChanged', this.bindings);
      onDone(true, newBinding);
    };
  }

  cancelRebindCapture() {
    this.captureCallback = null;
  }

  startGamepadRebindCapture(actionId, onDone) {
    this.cancelRebindCapture();
    const gp = this.getActiveGamepad();
    const baselineButtons = gp ? gp.buttons.map((b) => (b.value > 0.4 || b.pressed)) : [];
    const baselineAxes = gp ? gp.axes.map((a) => a) : [];
    this.gamepadCapture = {
      actionId,
      onDone,
      baselineButtons,
      baselineAxes,
      startedAt: performance.now(),
    };
  }

  cancelGamepadRebindCapture() {
    this.gamepadCapture = null;
  }

  // ==================== GAMEPAD POLLING ====================
  _onGamepadConnected(e) {
    this.connectedGamepadName = e.gamepad?.id || 'Controller';
    this._emit('gamepadStatusChanged', { connected: true, name: this.connectedGamepadName });
  }

  _onGamepadDisconnected() {
    const active = this.getActiveGamepad();
    this.connectedGamepadName = active ? active.id : null;
    this.gamepadPrevPressed.clear();
    this._emit('gamepadStatusChanged', { connected: Boolean(active), name: this.connectedGamepadName });
  }

  getActiveGamepad() {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return null;
    const pads = navigator.getGamepads();
    if (!pads) return null;
    for (const gp of pads) {
      if (gp && gp.connected) return gp;
    }
    return null;
  }

  /**
   * Polls connected gamepad every animation frame (even when paused / in Controls modal).
   * Handles rebind capture and fires one-shot discrete actions (shift, pause, camera, tcs, garage, respawn).
   */
  pollGamepad() {
    const gp = this.getActiveGamepad();
    const nextName = gp ? gp.id : null;
    if (nextName !== this.connectedGamepadName) {
      this.connectedGamepadName = nextName;
      this._emit('gamepadStatusChanged', { connected: Boolean(gp), name: nextName });
    }
    if (!gp) return null;

    // 1. Live rebind capture mode
    if (this.gamepadCapture) {
      const cap = this.gamepadCapture;
      // Brief 120ms guard so the click/button press that started capture isn't immediately captured
      if (performance.now() - cap.startedAt > 120) {
        // Check buttons first
        for (let i = 0; i < gp.buttons.length; i++) {
          const btn = gp.buttons[i];
          const pressed = btn.pressed || btn.value > 0.55;
          if (pressed && !cap.baselineButtons[i]) {
            const newBind = { type: 'button', index: i, label: formatGamepadButton(i) };
            this.gamepadBindings[cap.actionId] = newBind;
            this.saveGamepadConfig();
            this.gamepadCapture = null;
            this._emit('gamepadBindingsChanged', this.gamepadBindings);
            cap.onDone(true, newBind);
            return gp;
          }
          if (!pressed && cap.baselineButtons[i]) {
            cap.baselineButtons[i] = false;
          }
        }
        // Check analog axes
        for (let i = 0; i < gp.axes.length; i++) {
          const val = gp.axes[i];
          const baseVal = cap.baselineAxes[i] ?? 0;
          if (Math.abs(val) > 0.62 && Math.abs(val - baseVal) > 0.35) {
            const dir = val < 0 ? -1 : 1;
            const newBind = { type: 'axis', index: i, dir, label: formatGamepadAxis(i, dir) };
            this.gamepadBindings[cap.actionId] = newBind;
            this.saveGamepadConfig();
            this.gamepadCapture = null;
            this._emit('gamepadBindingsChanged', this.gamepadBindings);
            cap.onDone(true, newBind);
            return gp;
          }
        }
      }
      return gp;
    }

    // 2. Fire edge-triggered one-shot actions (pause, garage, shiftUp, shiftDown, camera, tcs, respawn)
    for (const action of KEYBIND_ACTIONS) {
      if (action.hold) continue;
      const val = readGamepadBindingValue(gp, this.gamepadBindings[action.id], this.gamepadDeadzone);
      const isDown = val > 0.52;
      const wasDown = this.gamepadPrevPressed.has(action.id);
      if (isDown && !wasDown) {
        this.gamepadPrevPressed.add(action.id);
        this._emit(action.id, { down: true, source: 'gamepad' });
      } else if (!isDown && wasDown) {
        this.gamepadPrevPressed.delete(action.id);
      }
    }

    return gp;
  }

  // ==================== KEYBOARD EVENTS ====================
  _isTypingInInput(event) {
    const el = event.target;
    if (!el) return false;
    const tag = el.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') {
      return !el.closest('.hidden');
    }
    return false;
  }

  _onKeyDown(event) {
    if (this.captureCallback) {
      this.captureCallback(event);
      return;
    }

    if (this.gamepadCapture && event.key === 'Escape') {
      event.preventDefault();
      const cb = this.gamepadCapture.onDone;
      this.gamepadCapture = null;
      cb(false, null);
      return;
    }

    if (this._isTypingInInput(event)) return;

    for (const action of KEYBIND_ACTIONS) {
      const binding = this.bindings[action.id];
      if (matchesBinding(event, binding)) {
        if (['Space', 'Backspace', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
          event.preventDefault();
        }
        const wasDown = this.pressedActions.has(action.id);
        this.pressedActions.add(action.id);
        if (!wasDown) {
          this._emit(action.id, { down: true, event, source: 'keyboard' });
        }
      }
    }
  }

  _onKeyUp(event) {
    for (const action of KEYBIND_ACTIONS) {
      const binding = this.bindings[action.id];
      if (matchesBinding(event, binding)) {
        this.pressedActions.delete(action.id);
      }
    }
  }

  _onBlur() {
    this.pressedActions.clear();
    this.touchPressedActions.clear();
  }

  isPressed(actionId) {
    return this.pressedActions.has(actionId) || this.touchPressedActions.has(actionId);
  }

  // ==================== UNIFIED DRIVING INPUT UPDATE ====================
  update(dt, prePolledGamepad = null) {
    // 1. Digital (Keyboard + Mobile Touch Buttons) smoothed analog layer
    const tDig = this.isPressed('throttle') ? 1 : 0;
    const bDig = this.isPressed('brake') ? 1 : 0;
    const hbDig = this.isPressed('handbrake') ? 1 : 0;

    let sDig = 0;
    if (this.isPressed('steerLeft')) sDig -= 1;
    if (this.isPressed('steerRight')) sDig += 1;

    const ratePedal = 9.0;
    const rateSteer = sDig === 0 ? 10.0 : 6.5;

    this._digitalAnalog.throttle += (tDig - this._digitalAnalog.throttle) * Math.min(1, dt * ratePedal);
    this._digitalAnalog.brake += (bDig - this._digitalAnalog.brake) * Math.min(1, dt * ratePedal);
    this._digitalAnalog.handbrake += (hbDig - this._digitalAnalog.handbrake) * Math.min(1, dt * 14.0);
    this._digitalAnalog.steer += (sDig - this._digitalAnalog.steer) * Math.min(1, dt * rateSteer);

    if (Math.abs(this._digitalAnalog.throttle) < 0.004) this._digitalAnalog.throttle = 0;
    if (Math.abs(this._digitalAnalog.brake) < 0.004) this._digitalAnalog.brake = 0;
    if (Math.abs(this._digitalAnalog.steer) < 0.004 && sDig === 0) this._digitalAnalog.steer = 0;

    // 2. Gamepad analog layer (smooth direct trigger & stick response)
    const gp = prePolledGamepad || this.getActiveGamepad();
    let gpThr = 0;
    let gpBrk = 0;
    let gpHb = 0;
    let gpSteer = 0;
    if (gp && !this.gamepadCapture) {
      const dz = this.gamepadDeadzone;
      gpThr = readGamepadBindingValue(gp, this.gamepadBindings.throttle, dz);
      gpBrk = readGamepadBindingValue(gp, this.gamepadBindings.brake, dz);
      gpHb = readGamepadBindingValue(gp, this.gamepadBindings.handbrake, dz);
      const gpLeft = readGamepadBindingValue(gp, this.gamepadBindings.steerLeft, dz);
      const gpRight = readGamepadBindingValue(gp, this.gamepadBindings.steerRight, dz);
      const rawGpSteer = clamp(gpRight - gpLeft, -1, 1);
      // Slight progressive curve (exponent 1.25) gives fine precision around center while preserving full lock
      gpSteer = Math.sign(rawGpSteer) * Math.pow(Math.abs(rawGpSteer), 1.25);
    }

    // 3. Mobile Gyroscope steering layer
    let gyroTarget = 0;
    if (this.mobileConfig.gyroEnabled && this.gyroHasSignal) {
      const relDeg = this.gyroRawDeg - this.gyroZeroDeg;
      const deadzoneDeg = 2.2;
      const absDeg = Math.abs(relDeg);
      if (absDeg > deadzoneDeg) {
        const maxDeg = Math.max(12, this.mobileConfig.gyroMaxTiltDeg - deadzoneDeg);
        const norm = clamp((absDeg - deadzoneDeg) / maxDeg, 0, 1);
        const curved = Math.pow(norm, 1.15);
        gyroTarget = Math.sign(relDeg) * curved * (this.mobileConfig.gyroInvert ? -1 : 1);
      }
    }
    this.gyroSteer += (gyroTarget - this.gyroSteer) * Math.min(1, dt * 14.0);
    if (Math.abs(this.gyroSteer) < 0.004 && gyroTarget === 0) this.gyroSteer = 0;

    // 4. Combine Keyboard/Touch + Gamepad + Gyro seamlessly (largest active input wins for steering!)
    this.analog.throttle = clamp(Math.max(this._digitalAnalog.throttle, gpThr), 0, 1);
    this.analog.brake = clamp(Math.max(this._digitalAnalog.brake, gpBrk), 0, 1);
    this.analog.handbrake = clamp(Math.max(this._digitalAnalog.handbrake, gpHb), 0, 1);

    let bestSteer = this._digitalAnalog.steer;
    if (Math.abs(gpSteer) > Math.abs(bestSteer)) bestSteer = gpSteer;
    if (this.mobileConfig.gyroEnabled && Math.abs(this.gyroSteer) > Math.abs(bestSteer)) {
      bestSteer = this.gyroSteer;
    }
    this.analog.steer = clamp(bestSteer, -1, 1);
  }

  getDrivingInput() {
    return { ...this.analog };
  }
}
