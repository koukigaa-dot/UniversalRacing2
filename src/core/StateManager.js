import {
  CIRCUITS,
  createDefaultCarSetup,
  getCategoryById,
  getCircuitById,
  getEngineById,
  getTireById,
  getWeatherById,
} from '../config/defaults.js';

const SETUP_STORAGE_KEY = 'ur2_car_setup_v1';

export class StateManager {
  constructor() {
    this.screen = 'title'; // 'title' | 'circuit' | 'driving'
    this.activeModal = null; // null | 'pause' | 'garage' | 'keyconfig'
    this.modalReturnTo = null; // tracks parent modal/screen when opening nested modal

    this.selectedCircuitId = CIRCUITS[0].id;
    this.selectedLayoutId = CIRCUITS[0].layouts[0].id;
    this.selectedWeatherId = 'sunny';

    this.carSetup = this.loadCarSetup();
    this.listeners = new Map();
  }

  on(eventName, callback) {
    if (!this.listeners.has(eventName)) {
      this.listeners.set(eventName, new Set());
    }
    this.listeners.get(eventName).add(callback);
    return () => this.listeners.get(eventName).delete(callback);
  }

  emit(eventName, payload) {
    const set = this.listeners.get(eventName);
    if (!set) return;
    for (const cb of set) cb(payload);
  }

  loadCarSetup() {
    const defaults = createDefaultCarSetup();
    try {
      const raw = localStorage.getItem(SETUP_STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return { ...defaults, ...parsed };
    } catch {
      return defaults;
    }
  }

  saveCarSetup() {
    try {
      localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify(this.carSetup));
    } catch {
      // ignore storage quota issues
    }
  }

  updateCarSetup(partial) {
    this.carSetup = { ...this.carSetup, ...partial };
    this.saveCarSetup();
    this.emit('setupChanged', this.carSetup);
  }

  setScreen(screen) {
    this.screen = screen;
    this.activeModal = null;
    this.modalReturnTo = null;
    this.emit('stateChanged', this.getSnapshot());
  }

  openModal(modalName, returnTo = null) {
    this.modalReturnTo = returnTo;
    this.activeModal = modalName;
    this.emit('stateChanged', this.getSnapshot());
  }

  closeModal() {
    if (this.modalReturnTo) {
      this.activeModal = this.modalReturnTo;
      this.modalReturnTo = null;
    } else {
      this.activeModal = null;
    }
    this.emit('stateChanged', this.getSnapshot());
  }

  isPaused() {
    return this.screen !== 'driving' || this.activeModal !== null;
  }

  selectCircuit(circuitId, layoutId = null) {
    const circuit = getCircuitById(circuitId);
    this.selectedCircuitId = circuit.id;
    this.selectedLayoutId = layoutId || circuit.layouts[0].id;
    this.emit('sessionConfigChanged', this.getSessionConfig());
  }

  selectWeather(weatherId) {
    this.selectedWeatherId = getWeatherById(weatherId).id;
    this.emit('sessionConfigChanged', this.getSessionConfig());
  }

  getSessionConfig() {
    const circuit = getCircuitById(this.selectedCircuitId);
    const layout = circuit.layouts.find((l) => l.id === this.selectedLayoutId) || circuit.layouts[0];
    const weather = getWeatherById(this.selectedWeatherId);
    return { circuit, layout, weather };
  }

  getMachineSummaryText() {
    const cat = getCategoryById(this.carSetup.categoryId);
    const eng = getEngineById(this.carSetup.engineTypeId);
    const tire = getTireById(this.carSetup.tireId);
    return `${cat.name} · ${eng.id} · ${this.carSetup.drivetrain} · ${tire.code}`;
  }

  getSnapshot() {
    return {
      screen: this.screen,
      activeModal: this.activeModal,
      paused: this.isPaused(),
    };
  }
}
