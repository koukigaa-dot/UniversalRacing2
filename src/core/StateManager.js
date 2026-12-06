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
const LAP_RECORDS_STORAGE_KEY = 'ur2_lap_records_v1';
const MAX_RANKING_ENTRIES = 10;

function sanitizeLapEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const timeSec = Number(raw.timeSec);
  if (!Number.isFinite(timeSec) || timeSec <= 1) return null;
  const recordedAt =
    typeof raw.recordedAt === 'string' && !Number.isNaN(Date.parse(raw.recordedAt))
      ? raw.recordedAt
      : new Date().toISOString();
  return {
    timeSec: Math.round(timeSec * 1000) / 1000,
    recordedAt,
    categoryId: getCategoryById(raw.categoryId).id,
    engineTypeId: getEngineById(raw.engineTypeId).id,
    drivetrain: typeof raw.drivetrain === 'string' ? raw.drivetrain : 'RWD',
    tireId: getTireById(raw.tireId).id,
    weatherId: getWeatherById(raw.weatherId).id,
  };
}

function sortAndTrimTop10(list) {
  return [...list]
    .sort((a, b) => {
      if (a.timeSec !== b.timeSec) return a.timeSec - b.timeSec;
      return String(a.recordedAt).localeCompare(String(b.recordedAt));
    })
    .slice(0, MAX_RANKING_ENTRIES);
}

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
    this.lapRecords = this.loadLapRecords();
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

  loadLapRecords() {
    const records = {};
    try {
      const raw = localStorage.getItem(LAP_RECORDS_STORAGE_KEY);
      if (!raw) return records;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return records;

      for (const [layoutId, bucket] of Object.entries(parsed)) {
        if (!bucket || typeof bucket !== 'object') continue;
        const overall = Array.isArray(bucket.overall)
          ? sortAndTrimTop10(bucket.overall.map(sanitizeLapEntry).filter(Boolean))
          : [];
        const byCategory = {};
        if (bucket.byCategory && typeof bucket.byCategory === 'object') {
          for (const [catId, list] of Object.entries(bucket.byCategory)) {
            if (!Array.isArray(list)) continue;
            const clean = sortAndTrimTop10(list.map(sanitizeLapEntry).filter(Boolean));
            if (clean.length > 0) byCategory[getCategoryById(catId).id] = clean;
          }
        }
        records[layoutId] = { overall, byCategory };
      }
    } catch {
      // Ignore corrupt storage
    }
    return records;
  }

  saveLapRecords() {
    try {
      localStorage.setItem(LAP_RECORDS_STORAGE_KEY, JSON.stringify(this.lapRecords));
    } catch {
      // ignore storage quota issues
    }
  }

  recordLapTime({ layoutId, timeSec, setup, weatherId = 'sunny', recordedAt = null }) {
    if (!layoutId || !Number.isFinite(timeSec) || timeSec <= 1) {
      return {
        entry: null,
        overallRank: null,
        categoryRank: null,
        isOverallBest: false,
        isCategoryBest: false,
      };
    }

    const entry = sanitizeLapEntry({
      timeSec,
      recordedAt: recordedAt || new Date().toISOString(),
      categoryId: setup?.categoryId,
      engineTypeId: setup?.engineTypeId,
      drivetrain: setup?.drivetrain,
      tireId: setup?.tireId,
      weatherId,
    });
    if (!entry) {
      return {
        entry: null,
        overallRank: null,
        categoryRank: null,
        isOverallBest: false,
        isCategoryBest: false,
      };
    }

    if (!this.lapRecords[layoutId]) {
      this.lapRecords[layoutId] = { overall: [], byCategory: {} };
    }
    const bucket = this.lapRecords[layoutId];
    const catId = entry.categoryId;

    const nextOverall = sortAndTrimTop10([...(bucket.overall || []), entry]);
    const nextCat = sortAndTrimTop10([...(bucket.byCategory[catId] || []), entry]);

    bucket.overall = nextOverall;
    bucket.byCategory[catId] = nextCat;

    const overallIdx = nextOverall.indexOf(entry);
    const catIdx = nextCat.indexOf(entry);

    this.saveLapRecords();
    this.emit('recordsChanged', { layoutId, entry });

    return {
      entry,
      overallRank: overallIdx >= 0 ? overallIdx + 1 : null,
      categoryRank: catIdx >= 0 ? catIdx + 1 : null,
      isOverallBest: overallIdx === 0,
      isCategoryBest: catIdx === 0,
    };
  }

  getOverallRanking(layoutId) {
    return this.lapRecords[layoutId]?.overall || [];
  }

  getCategoryRanking(layoutId, categoryId) {
    const catId = getCategoryById(categoryId).id;
    return this.lapRecords[layoutId]?.byCategory?.[catId] || [];
  }

  getBestLapForLayout(layoutId, categoryId = null) {
    if (categoryId) {
      return this.getCategoryRanking(layoutId, categoryId)[0] || null;
    }
    return this.getOverallRanking(layoutId)[0] || null;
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
    const asp = this.carSetup.aspiration || 'NA';
    const tx = this.carSetup.transmissionType || 'SCT';
    return `${cat.name} · ${eng.id} ${asp} · ${tx} · ${this.carSetup.drivetrain} · ${tire.code}`;
  }

  getSnapshot() {
    return {
      screen: this.screen,
      activeModal: this.activeModal,
      paused: this.isPaused(),
    };
  }
}
