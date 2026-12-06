/**
 * Deterministic Input-Playback Replay Recorder, Player & IndexedDB Storage Manager.
 * - Records quantized 60Hz driving inputs (RLE-compressed) + exact-tick discrete events
 *   (gear shifts, respawn, restart, and live mid-session Garage/TCS setup tuning changes).
 * - Guarantees bit-exact reproduction when paired with fixed-timestep VehiclePhysics.stepFixed().
 * - Persists saved replays in IndexedDB (with automatic localStorage fallback).
 */

const IDB_NAME = 'UniversalRacing2Replays';
const IDB_VERSION = 1;
const IDB_STORE = 'replays';
const LS_FALLBACK_KEY = 'ur2_replays_fallback_v1';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const REPLAY_TICK_HZ = 60;
export const REPLAY_DT = 1 / REPLAY_TICK_HZ;

function quantizeInput(raw) {
  const qt = Math.round(clamp(raw?.throttle || 0, 0, 1) * 1000);
  const qb = Math.round(clamp(raw?.brake || 0, 0, 1) * 1000);
  const qhb = Math.round(clamp(raw?.handbrake || 0, 0, 1) * 1000);
  const qs = Math.round(clamp(raw?.steer || 0, -1, 1) * 1000);
  return {
    qt,
    qb,
    qhb,
    qs,
    input: {
      throttle: qt / 1000,
      brake: qb / 1000,
      handbrake: qhb / 1000,
      steer: qs / 1000,
    },
  };
}

export class ReplayManager {
  constructor() {
    this.recording = null;
    this.playback = null;
    this._dbPromise = null;
  }

  // ==================== RECORDING ====================
  startRecording({ circuit, layout, weather, initialSetup }) {
    this.recording = {
      id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      version: 1,
      recordedAt: new Date().toISOString(),
      circuitId: circuit.id,
      layoutId: layout.id,
      circuitName: circuit.name,
      layoutName: circuit.layouts.length > 1 ? layout.name : '',
      weatherId: weather.id,
      weatherName: weather.name,
      weatherIcon: weather.icon || '',
      initialSetup: structuredClone(initialSetup),
      tickHz: REPLAY_TICK_HZ,
      totalTicks: 0,
      bestLapSec: null,
      tuningChangeCount: 0,
      // Flat RLE tuples: [runLen, qt, qb, qhb, qs, ...]
      rleInputs: [],
      // Discrete events triggered right before `tick` executes: { tick, type, setup? }
      events: [],
    };
  }

  isRecording() {
    return this.recording !== null;
  }

  hasRecordedSession() {
    return Boolean(this.recording && this.recording.totalTicks > 30);
  }

  getRecordingSummary() {
    if (!this.recording) return null;
    return {
      circuitName: this.recording.circuitName,
      layoutName: this.recording.layoutName,
      weatherName: this.recording.weatherName,
      weatherIcon: this.recording.weatherIcon,
      initialSetup: this.recording.initialSetup,
      durationSec: this.recording.totalTicks / this.recording.tickHz,
      totalTicks: this.recording.totalTicks,
      bestLapSec: this.recording.bestLapSec,
      tuningChangeCount: this.recording.tuningChangeCount,
    };
  }

  /**
   * Quantizes and RLE-records one 60Hz tick of driving inputs.
   * Returns the exact quantized input so live physics uses the identical floating-point values as playback!
   */
  recordTick(rawInput) {
    const q = quantizeInput(rawInput);
    if (!this.recording) return q.input;

    const rle = this.recording.rleInputs;
    const len = rle.length;
    if (
      len >= 5 &&
      rle[len - 5] < 30000 &&
      rle[len - 4] === q.qt &&
      rle[len - 3] === q.qb &&
      rle[len - 2] === q.qhb &&
      rle[len - 1] === q.qs
    ) {
      rle[len - 5] += 1;
    } else {
      rle.push(1, q.qt, q.qb, q.qhb, q.qs);
    }

    this.recording.totalTicks += 1;
    return q.input;
  }

  /**
   * Records a discrete event ('shiftUp' | 'shiftDown' | 'respawn' | 'restart' | 'setup')
   * scheduled at the current tick index (before the next recordTick executes).
   */
  recordEvent(type, setupSnapshot = null) {
    if (!this.recording) return;
    const curTick = this.recording.totalTicks;
    if (type === 'setup' && setupSnapshot) {
      const evs = this.recording.events;
      const last = evs[evs.length - 1];
      // Coalesce rapid Garage slider drags that occur while paused on the exact same tick
      if (last && last.tick === curTick && last.type === 'setup') {
        last.setup = structuredClone(setupSnapshot);
        return;
      }
      evs.push({ tick: curTick, type: 'setup', setup: structuredClone(setupSnapshot) });
      this.recording.tuningChangeCount += 1;
      return;
    }
    this.recording.events.push({ tick: curTick, type });
  }

  recordBestLap(timeSec) {
    if (!this.recording || !Number.isFinite(timeSec) || timeSec <= 1) return;
    if (this.recording.bestLapSec === null || timeSec < this.recording.bestLapSec) {
      this.recording.bestLapSec = Math.round(timeSec * 1000) / 1000;
    }
  }

  finalizeRecording() {
    if (!this.recording) return null;
    const data = {
      ...this.recording,
      durationSec: Math.round((this.recording.totalTicks / this.recording.tickHz) * 10) / 10,
    };
    this.recording = null;
    return data;
  }

  discardRecording() {
    this.recording = null;
  }

  // ==================== PLAYBACK ====================
  startPlayback(replayData) {
    if (!replayData || !Array.isArray(replayData.rleInputs)) return false;
    this.playback = {
      data: replayData,
      tick: 0,
      rleOffset: 0,
      rleRemaining: 0,
      curInput: { throttle: 0, brake: 0, handbrake: 0, steer: 0 },
      eventCursor: 0,
      paused: false,
      speed: 1,
      finished: false,
    };
    return true;
  }

  restartPlayback() {
    if (!this.playback) return;
    const data = this.playback.data;
    const speed = this.playback.speed;
    this.startPlayback(data);
    this.playback.speed = speed;
  }

  stopPlayback() {
    this.playback = null;
  }

  isPlaying() {
    return this.playback !== null;
  }

  setPlaybackPaused(paused) {
    if (!this.playback) return;
    this.playback.paused = Boolean(paused);
  }

  togglePlaybackPaused() {
    if (!this.playback) return false;
    if (this.playback.finished) {
      this.restartPlayback();
      return false;
    }
    this.playback.paused = !this.playback.paused;
    return this.playback.paused;
  }

  setPlaybackSpeed(speed) {
    if (!this.playback) return;
    this.playback.speed = clamp(Number(speed) || 1, 0.25, 4);
  }

  /**
   * Advances playback by exactly 1 fixed tick (1/60s), returning scheduled events and quantized driving input.
   */
  stepPlaybackTick() {
    const pb = this.playback;
    if (!pb || pb.finished) return { done: true, tick: pb?.tick ?? 0, input: null, events: [] };

    const data = pb.data;
    if (pb.tick >= data.totalTicks) {
      pb.finished = true;
      pb.paused = true;
      return { done: true, tick: pb.tick, input: pb.curInput, events: [] };
    }

    // Collect all discrete events scheduled for this exact tick (in original chronological order)
    const tickEvents = [];
    const allEvents = data.events || [];
    while (pb.eventCursor < allEvents.length && allEvents[pb.eventCursor].tick <= pb.tick) {
      tickEvents.push(allEvents[pb.eventCursor]);
      pb.eventCursor += 1;
    }

    // Decode next RLE sample
    if (pb.rleRemaining <= 0) {
      const rle = data.rleInputs;
      if (pb.rleOffset + 4 < rle.length) {
        pb.rleRemaining = rle[pb.rleOffset];
        pb.curInput = {
          throttle: rle[pb.rleOffset + 1] / 1000,
          brake: rle[pb.rleOffset + 2] / 1000,
          handbrake: rle[pb.rleOffset + 3] / 1000,
          steer: rle[pb.rleOffset + 4] / 1000,
        };
        pb.rleOffset += 5;
      } else {
        pb.rleRemaining = 1;
        pb.curInput = { throttle: 0, brake: 0, handbrake: 0, steer: 0 };
      }
    }
    pb.rleRemaining -= 1;

    const currentTick = pb.tick;
    pb.tick += 1;
    if (pb.tick >= data.totalTicks) {
      pb.finished = true;
    }

    return {
      done: false,
      tick: currentTick,
      input: pb.curInput,
      events: tickEvents,
    };
  }

  getPlaybackProgress() {
    const pb = this.playback;
    if (!pb) return null;
    const hz = pb.data.tickHz || REPLAY_TICK_HZ;
    const totalTicks = Math.max(1, pb.data.totalTicks || 1);
    return {
      tick: pb.tick,
      totalTicks,
      currentSec: pb.tick / hz,
      totalSec: totalTicks / hz,
      frac: clamp(pb.tick / totalTicks, 0, 1),
      paused: pb.paused,
      speed: pb.speed,
      finished: pb.finished,
    };
  }

  // ==================== PERSISTENCE (IndexedDB + localStorage fallback) ====================
  _openDB() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (this._dbPromise) return this._dbPromise;
    this._dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this._dbPromise;
  }

  async saveReplay(replayData) {
    if (!replayData || !replayData.id) return false;
    const db = await this._openDB();
    if (db) {
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put(replayData);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
    }
    // Fallback to localStorage
    try {
      const list = this._loadFallbackList().filter((r) => r.id !== replayData.id);
      list.unshift(replayData);
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(list.slice(0, 15)));
      return true;
    } catch {
      return false;
    }
  }

  async listReplays() {
    const db = await this._openDB();
    let list = [];
    if (db) {
      list = await new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).getAll();
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => resolve([]);
        } catch {
          resolve([]);
        }
      });
    } else {
      list = this._loadFallbackList();
    }
    return list.sort((a, b) => String(b.recordedAt || '').localeCompare(String(a.recordedAt || '')));
  }

  async getReplayById(id) {
    const db = await this._openDB();
    if (db) {
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).get(id);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
    return this._loadFallbackList().find((r) => r.id === id) || null;
  }

  async deleteReplay(id) {
    const db = await this._openDB();
    if (db) {
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).delete(id);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
    }
    try {
      const list = this._loadFallbackList().filter((r) => r.id !== id);
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  }

  _loadFallbackList() {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
}
