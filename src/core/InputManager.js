import {
  DEFAULT_KEYBINDS,
  KEYBIND_ACTIONS,
  formatKeyDisplay,
  matchesBinding,
} from '../config/keybinds.js';

const KEYBIND_STORAGE_KEY = 'ur2_keybinds_v1';

export class InputManager {
  constructor() {
    this.bindings = this.loadBindings();
    this.pressedActions = new Set();
    this.actionCallbacks = new Map();
    this.captureCallback = null;

    // Smoothed driving inputs for responsive keyboard driving
    this.analog = {
      throttle: 0,
      brake: 0,
      handbrake: 0,
      steer: 0, // -1 (left) to +1 (right)
    };

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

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

  startRebindCapture(actionId, onDone) {
    this.captureCallback = (event) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === 'Escape') {
        this.captureCallback = null;
        onDone(false, null);
        return;
      }

      // Ignore pure modifier keys by themselves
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

  _isTypingInInput(event) {
    const el = event.target;
    if (!el) return false;
    const tag = el.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') {
      // Ignore hidden modal inputs so lingering focus never blocks driving controls
      return !el.closest('.hidden');
    }
    return false;
  }

  _onKeyDown(event) {
    if (this.captureCallback) {
      this.captureCallback(event);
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
          this._emit(action.id, { down: true, event });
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
  }

  isPressed(actionId) {
    return this.pressedActions.has(actionId);
  }

  update(dt) {
    const tTarget = this.isPressed('throttle') ? 1 : 0;
    const bTarget = this.isPressed('brake') ? 1 : 0;
    const hbTarget = this.isPressed('handbrake') ? 1 : 0;

    let sTarget = 0;
    if (this.isPressed('steerLeft')) sTarget -= 1;
    if (this.isPressed('steerRight')) sTarget += 1;

    const ratePedal = 9.0;
    const rateSteer = sTarget === 0 ? 10.0 : 6.5;

    this.analog.throttle += (tTarget - this.analog.throttle) * Math.min(1, dt * ratePedal);
    this.analog.brake += (bTarget - this.analog.brake) * Math.min(1, dt * ratePedal);
    this.analog.handbrake += (hbTarget - this.analog.handbrake) * Math.min(1, dt * 14.0);
    this.analog.steer += (sTarget - this.analog.steer) * Math.min(1, dt * rateSteer);

    if (Math.abs(this.analog.throttle) < 0.004) this.analog.throttle = 0;
    if (Math.abs(this.analog.brake) < 0.004) this.analog.brake = 0;
    if (Math.abs(this.analog.steer) < 0.004 && sTarget === 0) this.analog.steer = 0;
  }

  getDrivingInput() {
    return { ...this.analog };
  }
}
