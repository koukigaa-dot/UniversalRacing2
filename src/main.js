import { SoundEngine } from './audio/SoundEngine.js';
import { buildTrackSamples } from './circuits/CircuitData.js';
import { TrackCollider } from './circuits/TrackCollider.js';
import { SUPERCHARGER_SPEC, computeTargetBoostBar, getTurboById } from './config/defaults.js';
import { TCS_LEVELS } from './config/defaults.js';
import { InputManager } from './core/InputManager.js';
import { SceneManager } from './core/SceneManager.js';
import { StateManager } from './core/StateManager.js';
import { UIManager } from './ui/UIManager.js';
import { VehicleController } from './vehicles/VehicleController.js';

class GameApp {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.state = new StateManager();
    this.input = new InputManager();
    this.sceneManager = new SceneManager(this.canvas);
    this.vehicle = new VehicleController(this.sceneManager.scene, this.state.carSetup);
    this.sound = new SoundEngine();

    this.activeLayoutId = null;
    this.trackData = null;
    this.trackCollider = null;
    this.lastGear = 1;
    this.revPreviewState = null;
    this.lowFuelWarned = false;
    this.emptyFuelWarned = false;

    this.ui = new UIManager(this.state, this.input, {
      onStartSession: () => this.startDrivingSession(),
      onRestartSession: () => this.restartDrivingSession(),
      onReturnTitle: () => this.returnToTitle(),
      onPreviewEngineRev: (engineId, revLimit, setupSnap) => this.startGarageRevPreview(engineId, revLimit, setupSnap),
    });

    this.lastTime = performance.now();
    this._bindAudioUnlock();
    this._bindGlobalActions();
    this._bindStateHooks();

    // Load initial circuit (Suzuka by default) for title screen backdrop showcase
    this._loadSessionCircuit(this.state.getSessionConfig());

    requestAnimationFrame((t) => this._loop(t));
  }

  _bindAudioUnlock() {
    const unlockOnce = () => {
      this.sound.unlock();
      this.sound.setVehicleCategory(this.state.carSetup.categoryId);
      this.sound.setAspiration(this.state.carSetup.aspiration, this.state.carSetup.turboType, this.state.carSetup.boostBar);
      this.sound.setEngineType(this.state.carSetup.engineTypeId);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });

    const btnMute = document.getElementById('btn-hud-mute');
    const mobMute = document.getElementById('mob-act-mute');
    const handleMuteToggle = () => {
      this.sound.unlock();
      const isMuted = this.sound.toggleMute();
      if (btnMute) {
        btnMute.classList.toggle('muted', isMuted);
        btnMute.textContent = isMuted ? '🔇 MUTE' : '🔊 SOUND';
      }
      if (mobMute) {
        mobMute.textContent = isMuted ? '🔇' : '🔊';
      }
    };
    if (btnMute) {
      btnMute.addEventListener('click', handleMuteToggle);
    }
    if (mobMute) {
      mobMute.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        handleMuteToggle();
      });
    }
  }

  startGarageRevPreview(engineTypeId, revLimit, setupSnap = null) {
    const s = setupSnap || this.state.carSetup;
    this.sound.unlock();
    this.sound.setVehicleCategory(s.categoryId);
    this.sound.setAspiration(s.aspiration, s.turboType, s.boostBar);
    this.sound.setEngineType(engineTypeId);
    this.sound.setActive(true);
    this.revPreviewState = {
      elapsed: 0,
      duration: 2.6,
      revLimit,
      engineTypeId,
      aspiration: s.aspiration || 'NA',
      turboType: s.turboType || 'mid',
      maxBoostBar: s.boostBar || 0,
      liveBoostBar: 0,
      setup: { ...s, engineTypeId, revLimit },
    };
  }

  _loadSessionCircuit(session) {
    const { circuit, layout, weather } = session;
    this.sceneManager.applyWeather(weather);
    this.vehicle.applyWeather(weather);

    if (this.activeLayoutId !== layout.id) {
      this.trackData = buildTrackSamples(layout.id);
      this.trackCollider = new TrackCollider(this.trackData);
      this.sceneManager.loadCircuit(this.trackData, circuit);
      this.vehicle.setSurfaceSampler((x, z, prevY, hint) =>
        this.trackCollider.sampleSurface(x, z, prevY, hint)
      );
      this.ui.hud.setTrackMap(this.trackData);
      this.activeLayoutId = layout.id;
    }

    const spawn = this.trackCollider.getSpawnTransform();
    this.trackCollider.resetProgress();
    const savedBest = this.state.getBestLapForLayout(layout.id, this.state.carSetup.categoryId);
    if (savedBest) {
      this.trackCollider.bestLapTime = savedBest.timeSec;
    }
    this.vehicle.reset(spawn.pos, spawn.heading, spawn.trackHint);
    this.sceneManager.snapCameraToTarget(this.vehicle.root);
    this.lastGear = 1;
    this.lowFuelWarned = false;
    this.emptyFuelWarned = false;
  }

  _bindStateHooks() {
    this.state.on('setupChanged', (setup) => {
      this.vehicle.applySetup(setup);
      this.sound.setVehicleCategory(setup.categoryId);
      this.sound.setAspiration(setup.aspiration, setup.turboType, setup.boostBar);
      this.sound.setEngineType(setup.engineTypeId);
      if (this.trackCollider && this.activeLayoutId) {
        const savedBest = this.state.getBestLapForLayout(this.activeLayoutId, setup.categoryId);
        this.trackCollider.bestLapTime = savedBest ? savedBest.timeSec : null;
      }
    });

    this.state.on('stateChanged', (snap) => {
      if (snap.screen === 'driving' && !snap.paused) {
        this.revPreviewState = null;
        this.sound.setVehicleCategory(this.state.carSetup.categoryId);
        this.sound.setAspiration(this.state.carSetup.aspiration, this.state.carSetup.turboType, this.state.carSetup.boostBar);
        this.sound.setEngineType(this.state.carSetup.engineTypeId);
        this.sound.setActive(true);
      } else if (!this.revPreviewState) {
        this.sound.setActive(false);
      }
    });
  }

  _bindGlobalActions() {
    // Pause key (Default: Backspace)
    this.input.onAction('pause', () => {
      if (this.state.screen !== 'driving') return;
      if (this.state.activeModal === 'pause') {
        this.state.closeModal();
      } else if (this.state.activeModal === null) {
        this.state.openModal('pause');
      }
    });

    // Garage shortcut key (Default: G) — accessible anytime while driving!
    this.input.onAction('garage', () => {
      if (this.state.screen !== 'driving') return;
      if (this.state.activeModal === 'garage') {
        this.state.closeModal();
      } else if (this.state.activeModal === null) {
        this.state.openModal('garage');
      }
    });

    // Shift Up / Down (Default: '@' and 'P')
    this.input.onAction('shiftUp', () => {
      if (this.state.isPaused()) return;
      this.vehicle.shiftUp();
    });

    this.input.onAction('shiftDown', () => {
      if (this.state.isPaused()) return;
      this.vehicle.shiftDown();
    });

    // Camera view toggle (Default: C)
    this.input.onAction('camera', () => {
      if (this.state.isPaused()) return;
      const mode = this.sceneManager.cycleCameraMode();
      this.ui.hud.updateSessionHeader(
        this.state.getSessionConfig(),
        this.state.getMachineSummaryText(),
        mode.name
      );
      this.ui.showToast(`カメラ切替: ${mode.name}`);
    });

    // TCS quick-cycle toggle (Default: T)
    this.input.onAction('tcs', () => {
      if (this.state.isPaused()) return;
      const cur = this.state.carSetup.tcsLevel ?? 2;
      const next = (cur + 1) % 6;
      this.state.updateCarSetup({ tcsLevel: next });
      const spec = TCS_LEVELS[next] || TCS_LEVELS[0];
      this.ui.showToast(`TCS: ${spec.label} (${spec.short})`);
    });

    // Instant respawn to pre-final-corner spawn point (Default: R)
    this.input.onAction('respawn', () => {
      if (this.state.screen !== 'driving' || this.state.isPaused()) return;
      this.respawnVehicle();
    });
  }

  startDrivingSession() {
    this.sound.unlock();
    const session = this.state.getSessionConfig();
    this.vehicle.applySetup(this.state.carSetup);
    this.sound.setVehicleCategory(this.state.carSetup.categoryId);
    this.sound.setAspiration(this.state.carSetup.aspiration, this.state.carSetup.turboType, this.state.carSetup.boostBar);
    this.sound.setEngineType(this.state.carSetup.engineTypeId);
    this._loadSessionCircuit(session);

    this.state.setScreen('driving');
    this.sound.setActive(true);
    this.ui.hud.updateSessionHeader(
      session,
      this.state.getMachineSummaryText(),
      this.sceneManager.getCameraMode().name
    );
    const layoutTag = session.circuit.layouts.length > 1 ? ` [${session.layout.name}]` : '';
    this.ui.showToast(`${session.circuit.name}${layoutTag} (${session.weather.name}) 走行開始`);
  }

  respawnVehicle() {
    if (!this.trackCollider) return;
    const spawn = this.trackCollider.getSpawnTransform();
    this.trackCollider.resetProgress(true);
    this.vehicle.reset(spawn.pos, spawn.heading, spawn.trackHint);
    this.sceneManager.snapCameraToTarget(this.vehicle.root);
    this.lastGear = 1;
    this.lowFuelWarned = false;
    this.emptyFuelWarned = false;
    this.ui.showToast('最終コーナー手前へリスポーンしました');
  }

  restartDrivingSession() {
    if (this.trackCollider) {
      const spawn = this.trackCollider.getSpawnTransform();
      this.trackCollider.resetProgress();
      this.vehicle.reset(spawn.pos, spawn.heading, spawn.trackHint);
      this.sceneManager.snapCameraToTarget(this.vehicle.root);
      this.lastGear = 1;
      this.lowFuelWarned = false;
      this.emptyFuelWarned = false;
    }
    this.ui.showToast('セッションをリスタートしました');
  }

  returnToTitle() {
    this.sound.setActive(false);
    this.revPreviewState = null;
    if (this.trackCollider) {
      const spawn = this.trackCollider.getSpawnTransform();
      this.vehicle.reset(spawn.pos, spawn.heading, spawn.trackHint);
    }
    this.state.setScreen('title');
  }

  _formatTimeShort(sec) {
    const m = Math.floor(sec / 60);
    const s = (sec % 60).toFixed(3).padStart(6, '0');
    return `${m}:${s}`;
  }

  _updateGarageRevPreview(dt) {
    if (!this.revPreviewState) return;
    const st = this.revPreviewState;
    st.elapsed += dt;
    if (st.elapsed >= st.duration) {
      this.revPreviewState = null;
      if (this.state.isPaused()) this.sound.setActive(false);
      return;
    }

    // Smooth idle -> redline blip -> overrun drop envelope
    const t = st.elapsed;
    let rpm = 1200;
    let throttle = 0;
    if (t < 0.35) {
      // Quick idle listen (great for hearing 4-Rotor peripheral port brap!)
      rpm = 1250;
      throttle = 0.08;
    } else if (t < 1.45) {
      // Full-throttle sweep up to redline
      const u = (t - 0.35) / 1.1;
      rpm = 1250 + (st.revLimit - 1150) * Math.pow(u, 0.85);
      throttle = 1.0;
    } else if (t < 1.75) {
      // Brief rev-limiter kiss!
      rpm = st.revLimit;
      throttle = 0.95;
    } else {
      // Snap lift-off overrun drop
      const u = (t - 1.75) / (st.duration - 1.75);
      rpm = st.revLimit - (st.revLimit - 1300) * Math.pow(u, 0.65);
      throttle = 0.0;
    }

    // Simulate realistic boost spool during garage rev test (so TB spool+BOV & SC whine play accurately!)
    if (st.aspiration === 'NA') {
      st.liveBoostBar = 0;
    } else {
      const targetB = computeTargetBoostBar(st.setup, rpm) * (throttle > 0.05 ? Math.pow(throttle, 0.72) : 0);
      const spec = st.aspiration === 'TB' ? getTurboById(st.turboType) : SUPERCHARGER_SPEC;
      const rate = targetB >= st.liveBoostBar ? spec.spoolUpRate : spec.spoolDownRate;
      st.liveBoostBar += (targetB - st.liveBoostBar) * Math.min(1, dt * rate);
    }

    this.sound.update(
      {
        rpm,
        revLimit: st.revLimit,
        throttle,
        speedKmh: 0,
        maxSlipUtil: 0,
        aspiration: st.aspiration,
        turboType: st.turboType,
        boostBar: st.liveBoostBar,
        maxBoostBar: st.maxBoostBar,
      },
      { wetness: 0 },
      dt
    );
  }

  _loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    // Poll connected Gamepad every frame (enables live controller rebind capture & pause button even in menus!)
    const activeGamepad = this.input.pollGamepad();

    if (this.state.screen === 'driving' && !this.state.isPaused()) {
      this.input.update(dt, activeGamepad);
      this.ui.mobileControls?.updateVisuals();
      const telemetry = this.vehicle.update(dt, this.input.getDrivingInput());

      // Detect gear shifts (both MT & AT) for shift clunk + high-RPM exhaust pop
      if (telemetry.gear !== this.lastGear) {
        const rpmFrac = Math.min(1, telemetry.rpm / Math.max(4000, telemetry.revLimit));
        this.sound.triggerShiftSound(rpmFrac, telemetry.gear < this.lastGear);
        this.lastGear = telemetry.gear;
      }

      // Real-time engine, tire squeal & wind audio synthesis
      this.sound.update(telemetry, this.state.getSessionConfig().weather, dt);

      // Track lap progress & pit service
      if (this.trackCollider && telemetry.surfaceSample) {
        const lapInfo = this.trackCollider.updateLapProgress(dt, telemetry.surfaceSample.frac);
        telemetry.lapTime = lapInfo.currentLapTime;
        telemetry.bestLap = lapInfo.bestLap;
        telemetry.lapCount = lapInfo.lapCount;

        if (lapInfo.lapCompleted && lapInfo.completedTime !== null) {
          const session = this.state.getSessionConfig();
          const rankInfo = this.state.recordLapTime({
            layoutId: session.layout.id,
            timeSec: lapInfo.completedTime,
            setup: this.state.carSetup,
            weatherId: session.weather.id,
          });
          const timeStr = this._formatTimeShort(lapInfo.completedTime);
          const lapNum = lapInfo.lapCount - 1;
          if (rankInfo.isOverallBest) {
            this.ui.showToast(`NEW OVERALL BEST! LAP ${lapNum}: ${timeStr}`);
          } else if (rankInfo.isCategoryBest) {
            this.ui.showToast(`NEW CLASS BEST! LAP ${lapNum}: ${timeStr} (総合 #${rankInfo.overallRank ?? '-'})`);
          } else if (rankInfo.overallRank || rankInfo.categoryRank) {
            this.ui.showToast(
              `LAP ${lapNum} 完了: ${timeStr} (総合 #${rankInfo.overallRank ?? '-'} / 車種 #${rankInfo.categoryRank ?? '-'})`
            );
          } else {
            this.ui.showToast(`LAP ${lapNum} 完了: ${timeStr}`);
          }
        }

        // Pit box service: slowing inside pit box swaps to fresh tires and refuels automatically
        if (
          telemetry.surfaceSample.inPitBox &&
          telemetry.speedKmh < 85 &&
          this.trackCollider.pitServiceCooldown <= 0
        ) {
          this.vehicle.servicePitTires();
          this.lowFuelWarned = false;
          this.emptyFuelWarned = false;
          this.trackCollider.pitServiceCooldown = 15;
          this.ui.showToast('PIT SERVICE: タイヤ交換＆燃料満タン給油完了');
        }
      }

      // Low fuel & empty fuel alerts
      if (!this.lowFuelWarned && telemetry.fuelFraction <= 0.15 && telemetry.fuelL > 0.05) {
        this.lowFuelWarned = true;
        this.ui.showToast('FUEL WARNING: 残燃料 15% 以下 — ピットインで給油可能');
      } else if (!this.emptyFuelWarned && telemetry.fuelL <= 0.05) {
        this.emptyFuelWarned = true;
        this.ui.showToast('FUEL EMPTY: 燃料切れ！ピットボックスで給油してください');
      }

      this.sceneManager.updateCamera(dt, this.vehicle.root, 'driving', telemetry.speedKmh, this.vehicle.visualSpec);
      this.ui.hud.update(telemetry, dt);
    } else {
      if (this.revPreviewState) {
        this._updateGarageRevPreview(dt);
      }
      if (this.state.screen !== 'driving') {
        this.sceneManager.updateCamera(dt, this.vehicle.root, 'showcase', 0, this.vehicle.visualSpec);
      }
    }

    this.sceneManager.render();
    requestAnimationFrame((t) => this._loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__UR2__ = new GameApp();
});
