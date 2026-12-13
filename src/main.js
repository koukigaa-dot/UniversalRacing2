import { SoundEngine } from './audio/SoundEngine.js';
import { buildTrackSamples } from './circuits/CircuitData.js';
import { TrackCollider } from './circuits/TrackCollider.js';
import {
  SUPERCHARGER_SPEC,
  TCS_LEVELS,
  computeTargetBoostBar,
  getCategoryById,
  getCircuitById,
  getEngineById,
  getTireById,
  getTurboById,
  getWeatherById,
} from './config/defaults.js';
import { InputManager } from './core/InputManager.js';
import { REPLAY_DT, ReplayManager } from './core/ReplayManager.js';
import { SceneManager } from './core/SceneManager.js';
import { StateManager } from './core/StateManager.js';
import { UIManager } from './ui/UIManager.js';
import { VehicleController } from './vehicles/VehicleController.js';

const REPLAY_SPEEDS = [0.5, 1, 2, 4];

class GameApp {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.state = new StateManager();
    this.input = new InputManager();
    this.replay = new ReplayManager();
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

    // Fixed-tick accumulator (60 Hz = 2x 120 Hz physics substeps) for bit-exact Replay determinism
    this.simAccumulator = 0;
    this.replaySessionConfig = null;
    this.replayCurrentSetup = null;
    this.lastTelemetry = null;

    this.ui = new UIManager(this.state, this.input, this.replay, {
      onStartSession: () => this.startDrivingSession(),
      onRestartSession: () => this.restartDrivingSession(),
      onReturnTitle: () => this.requestReturnToTitle(),
      onPreviewEngineRev: (engineId, revLimit, setupSnap) => this.startGarageRevPreview(engineId, revLimit, setupSnap),
      onPlayReplay: (rep) => this.startReplayPlayback(rep),
      onConfirmSaveReplay: () => this.confirmSaveReplayAndExit(),
      onDiscardReplay: () => this.discardReplayAndExit(),
      onToggleReplayPlayPause: () => this.toggleReplayPlayPause(),
      onRestartReplay: () => this.restartReplayPlayback(),
      onCycleReplaySpeed: () => this.cycleReplaySpeed(),
      onCycleCamera: () => this.cycleCameraView(),
      onExitReplay: () => this.stopReplayPlayback(),
    });

    this.lastTime = performance.now();
    this._bindAudioUnlock();
    this._bindGlobalActions();
    this._bindStateHooks();

    // Load initial circuit (Suzuka by default) for title screen backdrop showcase
    this._loadSessionCircuit(this.state.getSessionConfig(), this.state.carSetup, false);

    requestAnimationFrame((t) => this._loop(t));
  }

  _formatSetupSummary(setup) {
    const cat = getCategoryById(setup.categoryId);
    const eng = getEngineById(setup.engineTypeId);
    const tire = getTireById(setup.tireId);
    const asp = setup.aspiration || 'NA';
    const tx = setup.transmissionType || 'SCT';
    return `${cat.name} · ${eng.id} ${asp} · ${tx} · ${setup.drivetrain} · ${tire.code}`;
  }

  _bindAudioUnlock() {
    const unlockOnce = () => {
      const s = this.replay.isPlaying() && this.replayCurrentSetup ? this.replayCurrentSetup : this.state.carSetup;
      this.sound.unlock();
      this.sound.setCircuitAcousticProfile(this.state.selectedCircuitId);
      this.sound.setVehicleCategory(s.categoryId);
      this.sound.setAspiration(s.aspiration, s.turboType, s.boostBar);
      this.sound.setEngineType(s.engineTypeId);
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
    if (btnMute) btnMute.addEventListener('click', handleMuteToggle);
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
    const eng = getEngineById(engineTypeId);
    const idleHoldSec = eng.category === 'real' ? 0.62 : 0.40;
    const rampSec = eng.revPreviewRampSec ?? 1.08;
    const holdRedlineSec = 0.32;
    const coastSec = 0.95;
    this.sound.unlock();
    this.sound.setCameraMode('garage');
    this.sound.setVehicleCategory(s.categoryId);
    this.sound.setAspiration(s.aspiration, s.turboType, s.boostBar);
    this.sound.setEngineType(engineTypeId);
    this.sound.setActive(true);
    this.revPreviewState = {
      elapsed: 0,
      idleHoldSec,
      rampSec,
      holdRedlineSec,
      duration: idleHoldSec + rampSec + holdRedlineSec + coastSec,
      idleRpm: eng.idleRpm ?? 1000,
      revLimit,
      engineTypeId,
      aspiration: s.aspiration || 'NA',
      turboType: s.turboType || 'mid',
      maxBoostBar: s.boostBar || 0,
      liveBoostBar: 0,
      setup: { ...s, engineTypeId, revLimit },
    };
  }

  _loadSessionCircuit(session, carSetup, isReplay = false) {
    const { circuit, layout, weather } = session;
    this.sceneManager.applyWeather(weather);
    this.vehicle.applyWeather(weather);
    this.sound.setCircuitAcousticProfile(circuit.id);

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
    if (!isReplay) {
      const savedBest = this.state.getBestLapForLayout(layout.id, carSetup.categoryId);
      if (savedBest) {
        this.trackCollider.bestLapTime = savedBest.timeSec;
      }
    }
    this.vehicle.reset(spawn.pos, spawn.heading, spawn.trackHint);
    this.lastTelemetry = this.vehicle.physics.getTelemetry({ throttle: 0, brake: 0, handbrake: 0, steer: 0 });
    this.lastTelemetry.sessionLaps = this.trackCollider.sessionLaps;
    this.lastTelemetry.sessionFastestLap = this.trackCollider.sessionFastestLap;
    this.ui.hud.resetSessionLaps();
    this.sceneManager.snapCameraToTarget(this.vehicle.root);
    this.lastGear = 1;
    this.lowFuelWarned = false;
    this.emptyFuelWarned = false;
    this.simAccumulator = 0;
  }

  _bindStateHooks() {
    this.state.on('setupChanged', (setup) => {
      if (this.replay.isPlaying()) return;
      this.vehicle.applySetup(setup);
      this.sound.setVehicleCategory(setup.categoryId);
      this.sound.setAspiration(setup.aspiration, setup.turboType, setup.boostBar);
      this.sound.setEngineType(setup.engineTypeId);
      if (this.trackCollider && this.activeLayoutId) {
        const savedBest = this.state.getBestLapForLayout(this.activeLayoutId, setup.categoryId);
        this.trackCollider.bestLapTime = savedBest ? savedBest.timeSec : null;
      }
      // Record live mid-session Garage & TCS tuning changes into active Replay!
      if (this.state.screen === 'driving' && this.replay.isRecording()) {
        this.replay.recordEvent('setup', setup);
      }
    });

    this.state.on('stateChanged', (snap) => {
      if (snap.screen === 'driving' && !snap.paused) {
        this.revPreviewState = null;
        this.simAccumulator = 0;
        const activeSetup = this.replay.isPlaying() && this.replayCurrentSetup
          ? this.replayCurrentSetup
          : this.state.carSetup;
        this.sound.setVehicleCategory(activeSetup.categoryId);
        this.sound.setAspiration(activeSetup.aspiration, activeSetup.turboType, activeSetup.boostBar);
        this.sound.setEngineType(activeSetup.engineTypeId);
        this.sound.setCameraMode(this.sceneManager.getCameraMode().id);
        const replayPaused = this.replay.isPlaying() && this.replay.playback?.paused;
        this.sound.setActive(!replayPaused);
      } else if (!this.revPreviewState) {
        this.sound.setActive(false);
      }
    });
  }

  cycleCameraView() {
    const mode = this.sceneManager.cycleCameraMode();
    this.sound.setCameraMode(mode.id);
    const session = this.replay.isPlaying() && this.replaySessionConfig
      ? this.replaySessionConfig
      : this.state.getSessionConfig();
    const summary = this.replay.isPlaying() && this.replayCurrentSetup
      ? `[REPLAY] ${this._formatSetupSummary(this.replayCurrentSetup)}`
      : this.state.getMachineSummaryText();
    this.ui.hud.updateSessionHeader(session, summary, mode.name);
    if (this.replay.isPlaying()) {
      this.ui.replayModal.updatePlaybackBar(this.replay.getPlaybackProgress(), mode.name);
    }
    this.ui.showToast(`カメラ切替: ${mode.name}`);
  }

  _bindGlobalActions() {
    // Pause key (Default: Backspace)
    this.input.onAction('pause', () => {
      if (this.state.screen !== 'driving') return;
      if (this.replay.isPlaying()) {
        this.toggleReplayPlayPause();
        return;
      }
      if (this.state.activeModal === 'pause') {
        this.state.closeModal();
      } else if (this.state.activeModal === null) {
        this.state.openModal('pause');
      }
    });

    // Garage shortcut key (Default: G) — accessible anytime while driving!
    this.input.onAction('garage', () => {
      if (this.state.screen !== 'driving' || this.replay.isPlaying()) return;
      if (this.state.activeModal === 'garage') {
        this.state.closeModal();
      } else if (this.state.activeModal === null) {
        this.state.openModal('garage');
      }
    });

    // Shift Up / Down (Default: '@' and 'P')
    this.input.onAction('shiftUp', () => {
      if (this.state.isPaused() || this.replay.isPlaying()) return;
      if (this.vehicle.shiftUp()) {
        this.replay.recordEvent('shiftUp');
      }
    });

    this.input.onAction('shiftDown', () => {
      if (this.state.isPaused() || this.replay.isPlaying()) return;
      if (this.vehicle.shiftDown()) {
        this.replay.recordEvent('shiftDown');
      }
    });

    // Camera view toggle (Default: C) — works in BOTH driving & replay!
    this.input.onAction('camera', () => {
      if (this.state.screen !== 'driving' || this.state.activeModal !== null) return;
      this.cycleCameraView();
    });

    // MFD page switch (Default: Q = prev, W = next) — works in BOTH driving & replay!
    this.input.onAction('mfdPrev', () => {
      if (this.state.screen !== 'driving' || this.state.activeModal !== null) return;
      this.ui.hud.cycleMfd(-1);
    });
    this.input.onAction('mfdNext', () => {
      if (this.state.screen !== 'driving' || this.state.activeModal !== null) return;
      this.ui.hud.cycleMfd(1);
    });

    // TCS quick-cycle toggle (Default: T)
    this.input.onAction('tcs', () => {
      if (this.state.isPaused() || this.replay.isPlaying()) return;
      const cur = this.state.carSetup.tcsLevel ?? 2;
      const next = (cur + 1) % 6;
      this.state.updateCarSetup({ tcsLevel: next });
      const spec = TCS_LEVELS[next] || TCS_LEVELS[0];
      this.ui.showToast(`TCS: ${spec.label} (${spec.short})`);
    });

    // Instant respawn to pre-final-corner spawn point (Default: R)
    this.input.onAction('respawn', () => {
      if (this.state.screen !== 'driving' || this.state.isPaused() || this.replay.isPlaying()) return;
      this.respawnVehicle(true);
    });
  }

  startDrivingSession() {
    this.sound.unlock();
    this.replay.stopPlayback();
    this.replaySessionConfig = null;
    this.replayCurrentSetup = null;
    this.sceneManager.setReplayCameraMode(false);

    const session = this.state.getSessionConfig();
    this.vehicle.applySetup(this.state.carSetup);
    this.sound.setVehicleCategory(this.state.carSetup.categoryId);
    this.sound.setAspiration(this.state.carSetup.aspiration, this.state.carSetup.turboType, this.state.carSetup.boostBar);
    this.sound.setEngineType(this.state.carSetup.engineTypeId);
    this.sound.setCameraMode(this.sceneManager.getCameraMode().id);
    this._loadSessionCircuit(session, this.state.carSetup, false);

    // Begin deterministic Replay recording from course-in!
    this.replay.startRecording({
      circuit: session.circuit,
      layout: session.layout,
      weather: session.weather,
      initialSetup: this.state.carSetup,
    });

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

  respawnVehicle(recordEvent = false) {
    if (!this.trackCollider) return;
    const spawn = this.trackCollider.getSpawnTransform();
    this.trackCollider.resetProgress(true);
    this.vehicle.reset(spawn.pos, spawn.heading, spawn.trackHint);
    this.lastTelemetry = this.vehicle.physics.getTelemetry({ throttle: 0, brake: 0, handbrake: 0, steer: 0 });
    this.lastTelemetry.sessionLaps = this.trackCollider.sessionLaps;
    this.lastTelemetry.sessionFastestLap = this.trackCollider.sessionFastestLap;
    this.ui.hud.resetSessionLaps();
    this.sceneManager.snapCameraToTarget(this.vehicle.root);
    this.lastGear = 1;
    this.lowFuelWarned = false;
    this.emptyFuelWarned = false;
    if (recordEvent) {
      this.replay.recordEvent('respawn');
      this.ui.showToast('最終コーナー手前へリスポーンしました');
    }
  }

  restartDrivingSession(recordEvent = true) {
    if (this.trackCollider) {
      const spawn = this.trackCollider.getSpawnTransform();
      this.trackCollider.resetProgress();
      this.ui.hud.resetSessionLaps();
      this.vehicle.reset(spawn.pos, spawn.heading, spawn.trackHint);
      this.sceneManager.snapCameraToTarget(this.vehicle.root);
      this.lastGear = 1;
      this.lowFuelWarned = false;
      this.emptyFuelWarned = false;
    }
    if (recordEvent) {
      this.replay.recordEvent('restart');
      this.ui.showToast('セッションをリスタートしました');
    }
  }

  /**
   * Called when user chooses "EXIT TO TITLE" from Pause menu:
   * Prompts whether to save or discard the recorded replay!
   */
  requestReturnToTitle() {
    if (this.replay.isPlaying()) {
      this.stopReplayPlayback();
      return;
    }
    if (this.replay.hasRecordedSession()) {
      this.state.openModal('replay_save', 'pause');
      return;
    }
    this.replay.discardRecording();
    this._exitToTitleNow();
  }

  async confirmSaveReplayAndExit() {
    const finalized = this.replay.finalizeRecording();
    if (finalized) {
      const saved = await this.replay.saveReplay(finalized);
      this.ui.showToast(saved ? 'リプレイを保存しました' : 'リプレイの保存に失敗しました');
    }
    this._exitToTitleNow();
  }

  discardReplayAndExit() {
    this.replay.discardRecording();
    this.ui.showToast('リプレイデータを破棄しました');
    this._exitToTitleNow();
  }

  _exitToTitleNow() {
    this.sound.setActive(false);
    this.revPreviewState = null;
    this.sceneManager.setReplayCameraMode(false);
    if (this.trackCollider) {
      const spawn = this.trackCollider.getSpawnTransform();
      this.vehicle.reset(spawn.pos, spawn.heading, spawn.trackHint);
    }
    this.state.setScreen('title');
  }

  // ==================== REPLAY PLAYBACK LIFECYCLE ====================
  startReplayPlayback(replayData) {
    if (!replayData) return;
    this.sound.unlock();
    this.replay.discardRecording();

    const circuit = getCircuitById(replayData.circuitId);
    const layout = circuit.layouts.find((l) => l.id === replayData.layoutId) || circuit.layouts[0];
    const weather = getWeatherById(replayData.weatherId);
    const initialSetup = structuredClone(replayData.initialSetup);

    this.replaySessionConfig = { circuit, layout, weather };
    this.replayCurrentSetup = initialSetup;

    this.replay.startPlayback(replayData);
    this.vehicle.applySetup(initialSetup);
    this.sound.setVehicleCategory(initialSetup.categoryId);
    this.sound.setAspiration(initialSetup.aspiration, initialSetup.turboType, initialSetup.boostBar);
    this.sound.setEngineType(initialSetup.engineTypeId);
    this._loadSessionCircuit(this.replaySessionConfig, initialSetup, true);

    const camMode = this.sceneManager.setReplayCameraMode(true);
    this.sound.setCameraMode(camMode.id);
    this.state.setScreen('driving');
    this.sound.setActive(true);
    this.ui.hud.updateSessionHeader(
      this.replaySessionConfig,
      `[REPLAY] ${this._formatSetupSummary(initialSetup)}`,
      camMode.name
    );
    this.ui.replayModal.updatePlaybackBar(this.replay.getPlaybackProgress(), camMode.name);
    this.ui.showToast(`リプレイ再生開始: ${circuit.name}`);
  }

  restartReplayPlayback() {
    if (!this.replay.isPlaying() || !this.replay.playback) return;
    const data = this.replay.playback.data;
    const initialSetup = structuredClone(data.initialSetup);
    this.replayCurrentSetup = initialSetup;
    this.replay.restartPlayback();
    this.vehicle.applySetup(initialSetup);
    this.sound.setVehicleCategory(initialSetup.categoryId);
    this.sound.setAspiration(initialSetup.aspiration, initialSetup.turboType, initialSetup.boostBar);
    this.sound.setEngineType(initialSetup.engineTypeId);
    this._loadSessionCircuit(this.replaySessionConfig, initialSetup, true);
    this.sound.setActive(true);
    this.ui.hud.updateSessionHeader(
      this.replaySessionConfig,
      `[REPLAY] ${this._formatSetupSummary(initialSetup)}`,
      this.sceneManager.getCameraMode().name
    );
    this.ui.replayModal.updatePlaybackBar(this.replay.getPlaybackProgress(), this.sceneManager.getCameraMode().name);
  }

  toggleReplayPlayPause() {
    if (!this.replay.isPlaying()) return;
    const wasFinished = this.replay.playback?.finished;
    if (wasFinished) {
      this.restartReplayPlayback();
      return;
    }
    const paused = this.replay.togglePlaybackPaused();
    this.sound.setActive(!paused);
    this.ui.replayModal.updatePlaybackBar(this.replay.getPlaybackProgress(), this.sceneManager.getCameraMode().name);
  }

  cycleReplaySpeed() {
    if (!this.replay.isPlaying()) return;
    const cur = this.replay.playback.speed;
    const idx = REPLAY_SPEEDS.indexOf(cur);
    const next = REPLAY_SPEEDS[(idx + 1) % REPLAY_SPEEDS.length];
    this.replay.setPlaybackSpeed(next);
    this.ui.replayModal.updatePlaybackBar(this.replay.getPlaybackProgress(), this.sceneManager.getCameraMode().name);
  }

  stopReplayPlayback() {
    this.replay.stopPlayback();
    this.replaySessionConfig = null;
    this.replayCurrentSetup = null;
    this.sceneManager.setReplayCameraMode(false);

    // Restore player's actual Garage vehicle & audio untouched!
    const playerSetup = this.state.carSetup;
    this.vehicle.applySetup(playerSetup);
    this.sound.setVehicleCategory(playerSetup.categoryId);
    this.sound.setAspiration(playerSetup.aspiration, playerSetup.turboType, playerSetup.boostBar);
    this.sound.setEngineType(playerSetup.engineTypeId);
    this.sound.setCameraMode(this.sceneManager.getCameraMode().id);
    this._exitToTitleNow();
  }

  _applyReplayEvent(ev) {
    if (!ev) return;
    if (ev.type === 'shiftUp') {
      this.vehicle.shiftUp();
    } else if (ev.type === 'shiftDown') {
      this.vehicle.shiftDown();
    } else if (ev.type === 'respawn') {
      this.respawnVehicle(false);
    } else if (ev.type === 'restart') {
      this.restartDrivingSession(false);
    } else if (ev.type === 'setup' && ev.setup) {
      const nextSetup = structuredClone(ev.setup);
      this.replayCurrentSetup = nextSetup;
      this.vehicle.applySetup(nextSetup);
      this.sound.setVehicleCategory(nextSetup.categoryId);
      this.sound.setAspiration(nextSetup.aspiration, nextSetup.turboType, nextSetup.boostBar);
      this.sound.setEngineType(nextSetup.engineTypeId);
      const summary = `[REPLAY] ${this._formatSetupSummary(nextSetup)}`;
      this.ui.hud.updateSessionHeader(this.replaySessionConfig, summary, this.sceneManager.getCameraMode().name);
      this.ui.showToast(`🔧 リプレイ内チューニング反映: ${this._formatSetupSummary(nextSetup)}`);
    }
  }

  _stepSimulationTick(dt, drivingInput, isReplay) {
    const telemetry = this.vehicle.stepFixed(drivingInput, 2);

    // Detect gear shifts (both MT & AT) for shift clunk + high-RPM exhaust pop
    if (telemetry.gear !== this.lastGear) {
      const rpmFrac = Math.min(1, telemetry.rpm / Math.max(4000, telemetry.revLimit));
      this.sound.triggerShiftSound(rpmFrac, telemetry.gear < this.lastGear);
      this.lastGear = telemetry.gear;
    }

    // Trigger Sonic Boom audio, 3D shockwave burst, camera pulse & toast when breaking Mach 1.0!
    if (telemetry.sonicBoomTriggered) {
      this.sound.triggerSonicBoom(1.0);
      this.vehicle.triggerSonicBoom();
      this.sceneManager.triggerSonicBoomPulse();
      const machStr = (telemetry.mach || 1.0).toFixed(2);
      this.ui.showToast(`⚡ SONIC BOOM! 音速突破 (MACH ${machStr} · ${Math.round(telemetry.speedKmh)} km/h)`);
    }

    // Track lap progress & pit service
    if (this.trackCollider && telemetry.surfaceSample) {
      const lapInfo = this.trackCollider.updateLapProgress(dt, telemetry.surfaceSample.frac);
      telemetry.lapTime = lapInfo.currentLapTime;
      telemetry.bestLap = lapInfo.bestLap;
      telemetry.lapCount = lapInfo.lapCount;
      telemetry.sessionLaps = lapInfo.sessionLaps;
      telemetry.sessionFastestLap = lapInfo.sessionFastestLap;

      if (lapInfo.lapCompleted && lapInfo.completedTime !== null) {
        const timeStr = this._formatTimeShort(lapInfo.completedTime);
        const lapNum = lapInfo.lapCount - 1;
        if (isReplay) {
          this.ui.showToast(`[REPLAY] LAP ${lapNum} 完了: ${timeStr}`);
        } else {
          this.replay.recordBestLap(lapInfo.completedTime);
          const session = this.state.getSessionConfig();
          const rankInfo = this.state.recordLapTime({
            layoutId: session.layout.id,
            timeSec: lapInfo.completedTime,
            setup: this.state.carSetup,
            weatherId: session.weather.id,
          });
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
      }

      // Pit box service: deterministic for BOTH live driving and replay playback!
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
      if (!isReplay) this.ui.showToast('FUEL WARNING: 残燃料 15% 以下 — ピットインで給油可能');
    } else if (!this.emptyFuelWarned && telemetry.fuelL <= 0.05) {
      this.emptyFuelWarned = true;
      if (!isReplay) this.ui.showToast('FUEL EMPTY: 燃料切れ！ピットボックスで給油してください');
    }

    this.lastTelemetry = telemetry;
    return telemetry;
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

    const t = st.elapsed;
    const baseIdle = st.idleRpm ?? 1000;
    const idleStart = baseIdle * 1.04;
    const idleEnd = baseIdle * 1.12;
    const tIdleEnd = st.idleHoldSec ?? 0.40;
    const tRampEnd = tIdleEnd + (st.rampSec ?? 1.08);
    const tHoldEnd = tRampEnd + (st.holdRedlineSec ?? 0.32);
    let rpm = idleStart;
    let throttle = 0;
    if (t < tIdleEnd) {
      rpm = idleStart;
      throttle = 0.04;
    } else if (t < tRampEnd) {
      const u = (t - tIdleEnd) / Math.max(0.2, st.rampSec ?? 1.08);
      rpm = idleStart + Math.max(0, st.revLimit - idleStart) * Math.pow(u, 0.82);
      throttle = 1.0;
    } else if (t < tHoldEnd) {
      rpm = st.revLimit;
      throttle = 0.95;
    } else {
      const u = (t - tHoldEnd) / Math.max(0.2, st.duration - tHoldEnd);
      rpm = st.revLimit - Math.max(0, st.revLimit - idleEnd) * Math.pow(u, 0.65);
      throttle = 0.0;
    }

    if (st.aspiration === 'NA') {
      st.liveBoostBar = 0;
    } else {
      const targetB = computeTargetBoostBar(st.setup, rpm) * (throttle > 0.05 ? Math.pow(throttle, 0.72) : 0);
      const spec = st.aspiration === 'TB' ? getTurboById(st.turboType) : SUPERCHARGER_SPEC;
      const chargerCount = Math.max(1, Math.min(4, Math.round(st.setup?.chargerCount ?? 1)));
      const rate = targetB >= st.liveBoostBar ? spec.spoolUpRate * (1 + (chargerCount - 1) * 0.20) : spec.spoolDownRate;
      st.liveBoostBar += (targetB - st.liveBoostBar) * Math.min(1, dt * rate);
    }

    this.sound.resetSpatialToListener();
    this.sound.update(
      {
        rpm,
        idleRpm: baseIdle,
        revLimit: st.revLimit,
        throttle,
        speedKmh: 0,
        maxSlipUtil: 0,
        aspiration: st.aspiration,
        turboType: st.turboType,
        chargerCount: st.setup?.chargerCount ?? 1,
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

    if (this.state.screen === 'driving' && this.replay.isPlaying()) {
      // ==================== DETERMINISTIC REPLAY PLAYBACK LOOP ====================
      const pb = this.replay.playback;
      const weather = this.replaySessionConfig?.weather || this.state.getSessionConfig().weather;
      let telemetry = this.lastTelemetry;

      if (pb && !pb.paused && !pb.finished) {
        this.simAccumulator = Math.min(0.25, this.simAccumulator + dt * pb.speed);
        let ticksThisFrame = 0;
        while (this.simAccumulator >= REPLAY_DT && ticksThisFrame < 8) {
          const step = this.replay.stepPlaybackTick();
          if (step.done) {
            this.sound.setActive(false);
            this.ui.showToast('リプレイ再生終了');
            break;
          }
          for (const ev of step.events) {
            this._applyReplayEvent(ev);
          }
          telemetry = this._stepSimulationTick(REPLAY_DT, step.input, true);
          this.simAccumulator -= REPLAY_DT;
          ticksThisFrame += 1;
        }
      }

      // Smoothly interpolate rendered vehicle pose between 60Hz ticks (eliminates double-image judder!)
      const alpha = pb && !pb.paused && !pb.finished ? this.simAccumulator / REPLAY_DT : 1;
      this.vehicle.renderInterpolated(alpha, pb && !pb.paused ? dt * pb.speed : 0);
      this.vehicle.updateSonicBoomVisual(pb && !pb.paused ? dt * pb.speed : 0, telemetry?.mach || 0);

      const speedKmh = telemetry?.speedKmh || 0;
      this.sceneManager.updateCamera(
        dt,
        this.vehicle.root,
        'driving',
        speedKmh,
        this.vehicle.visualSpec
      );

      // Attach 3D sound source to the vehicle & update live acoustic Doppler shift relative to active camera!
      if (telemetry && pb && !pb.paused && !pb.finished) {
        this.sound.setCameraMode(this.sceneManager.getCameraMode().id);
        const camAudio = this.sceneManager.getCameraAudioFrame(dt);
        this.sound.updateSpatial(this.vehicle.root.position, telemetry.worldVel, camAudio, dt);
        this.sound.update(telemetry, weather, dt);
      }

      if (telemetry) {
        this.ui.hud.update(telemetry, dt);
      }
      this.ui.replayModal.updatePlaybackBar(
        this.replay.getPlaybackProgress(),
        this.sceneManager.getCameraMode().name
      );
    } else if (this.state.screen === 'driving' && !this.state.isPaused()) {
      // ==================== LIVE DRIVING + FIXED-TICK RECORDING LOOP ====================
      const weather = this.state.getSessionConfig().weather;
      this.simAccumulator = Math.min(0.1, this.simAccumulator + dt);
      let telemetry = this.lastTelemetry;

      while (this.simAccumulator >= REPLAY_DT) {
        this.input.update(REPLAY_DT, activeGamepad);
        const qInput = this.replay.recordTick(this.input.getDrivingInput());
        telemetry = this._stepSimulationTick(REPLAY_DT, qInput, false);
        this.simAccumulator -= REPLAY_DT;
      }

      // Smoothly interpolate rendered vehicle pose every display frame (60Hz/120Hz/144Hz -> zero double-vision!)
      const alpha = this.simAccumulator / REPLAY_DT;
      this.vehicle.renderInterpolated(alpha, dt);
      this.vehicle.updateSonicBoomVisual(dt, telemetry?.mach || 0);

      this.ui.mobileControls?.updateVisuals();
      if (telemetry) {
        this.sceneManager.updateCamera(dt, this.vehicle.root, 'driving', telemetry.speedKmh, this.vehicle.visualSpec);
        this.sound.setCameraMode(this.sceneManager.getCameraMode().id);
        const camAudio = this.sceneManager.getCameraAudioFrame(dt);
        this.sound.updateSpatial(this.vehicle.root.position, telemetry.worldVel, camAudio, dt);
        this.sound.update(telemetry, weather, dt);
        this.ui.hud.update(telemetry, dt);
      }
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
