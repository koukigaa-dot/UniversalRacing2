import {
  CIRCUITS,
  VEHICLE_CATEGORIES,
  createDefaultCarSetup,
  getCategoryById,
  getCircuitById,
  getEngineById,
  getTireById,
  getWeatherById,
  sanitizeCarSetup,
} from '../config/defaults.js';

const LEGACY_SETUP_STORAGE_KEY = 'ur2_car_setup_v1';
const SETUP_STORAGE_KEY = 'ur2_car_setups_v2';

export class StateManager {
  constructor() {
    this.screen = 'title'; // 'title' | 'circuit' | 'driving'
    this.activeModal = null; // null | 'pause' | 'garage' | 'keyconfig'
    this.modalReturnTo = null; // tracks parent modal/screen when opening nested modal

    this.selectedCircuitId = CIRCUITS[0].id;
    this.selectedLayoutId = CIRCUITS[0].layouts[0].id;
    this.selectedWeatherId = 'sunny';

    this.carSetupsByCategory = {};
    this.activeCategoryId = 'sports';
    this.carSetup = this.loadCarSetups();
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

  loadCarSetups() {
    const setups = {};
    let activeId = 'sports';

    try {
      const rawV2 = localStorage.getItem(SETUP_STORAGE_KEY);
      if (rawV2) {
        const parsed = JSON.parse(rawV2);
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.activeCategoryId === 'string') {
            activeId = getCategoryById(parsed.activeCategoryId).id;
          }
          if (parsed.setupsByCategory && typeof parsed.setupsByCategory === 'object') {
            for (const cat of VEHICLE_CATEGORIES) {
              if (parsed.setupsByCategory[cat.id]) {
                setups[cat.id] = sanitizeCarSetup(cat.id, parsed.setupsByCategory[cat.id]);
              }
            }
          }
        }
      } else {
        // Migrate legacy single-slot setup into its corresponding category slot
        const rawV1 = localStorage.getItem(LEGACY_SETUP_STORAGE_KEY);
        if (rawV1) {
          const parsedV1 = JSON.parse(rawV1);
          if (parsedV1 && typeof parsedV1 === 'object') {
            activeId = getCategoryById(parsedV1.categoryId || 'sports').id;
            setups[activeId] = sanitizeCarSetup(activeId, parsedV1);
          }
        }
      }
    } catch {
      // Ignore corrupt storage and fall back to defaults
    }

    if (!setups[activeId]) {
      setups[activeId] = createDefaultCarSetup(activeId);
    }

    this.carSetupsByCategory = setups;
    this.activeCategoryId = activeId;
    return setups[activeId];
  }

  saveCarSetup() {
    try {
      const payload = {
        activeCategoryId: this.activeCategoryId,
        setupsByCategory: this.carSetupsByCategory,
      };
      localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota issues
    }
  }

  getCategorySetup(categoryId) {
    const cat = getCategoryById(categoryId);
    if (!this.carSetupsByCategory[cat.id]) {
      this.carSetupsByCategory[cat.id] = createDefaultCarSetup(cat.id);
    }
    return this.carSetupsByCategory[cat.id];
  }

  hasSavedCategorySetup(categoryId) {
    const cat = getCategoryById(categoryId);
    return Boolean(this.carSetupsByCategory[cat.id]);
  }

  selectCategory(categoryId) {
    const cat = getCategoryById(categoryId);
    // Ensure current category's setup is stored before switching
    if (this.carSetup && this.carSetup.categoryId) {
      this.carSetupsByCategory[this.carSetup.categoryId] = this.carSetup;
    }

    const nextSetup = sanitizeCarSetup(cat.id, this.carSetupsByCategory[cat.id]);
    this.carSetupsByCategory[cat.id] = nextSetup;
    this.activeCategoryId = cat.id;
    this.carSetup = nextSetup;
    this.saveCarSetup();
    this.emit('setupChanged', this.carSetup);
    return this.carSetup;
  }

  resetCurrentCategorySetup() {
    const catId = this.activeCategoryId || this.carSetup.categoryId || 'sports';
    const fresh = createDefaultCarSetup(catId);
    this.carSetupsByCategory[catId] = fresh;
    this.activeCategoryId = catId;
    this.carSetup = fresh;
    this.saveCarSetup();
    this.emit('setupChanged', this.carSetup);
    return this.carSetup;
  }

  updateCarSetup(partial) {
    if (!partial || typeof partial !== 'object') return;
    if (partial.categoryId && partial.categoryId !== this.activeCategoryId) {
      const cat = getCategoryById(partial.categoryId);
      const base = this.getCategorySetup(cat.id);
      const next = sanitizeCarSetup(cat.id, { ...base, ...partial });
      this.carSetupsByCategory[cat.id] = next;
      this.activeCategoryId = cat.id;
      this.carSetup = next;
    } else {
      const catId = this.activeCategoryId || this.carSetup.categoryId || 'sports';
      const next = sanitizeCarSetup(catId, { ...this.carSetup, ...partial });
      this.carSetupsByCategory[catId] = next;
      this.activeCategoryId = catId;
      this.carSetup = next;
    }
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
