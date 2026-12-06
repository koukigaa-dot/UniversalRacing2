import { CircuitSelect } from './CircuitSelect.js';
import { GarageModal } from './GarageModal.js';
import { HudController } from './HudController.js';
import { KeyConfigModal } from './KeyConfigModal.js';
import { MobileControls } from './MobileControls.js';
import { ReplayModal } from './ReplayModal.js';

export class UIManager {
  constructor(stateManager, inputManager, replayManager, handlers) {
    this.state = stateManager;
    this.input = inputManager;
    this.replay = replayManager;
    this.handlers = handlers;

    this.screenTitle = document.getElementById('screen-title');
    this.screenCircuit = document.getElementById('screen-circuit');
    this.modalPause = document.getElementById('modal-pause');
    this.elTitleCar = document.getElementById('title-active-car');
    this.toastContainer = document.getElementById('toast-container');

    this.hud = new HudController();
    this.mobileControls = new MobileControls(
      inputManager,
      (msg) => this.showToast(msg),
      () => this.toggleFullscreen()
    );
    this.circuitSelect = new CircuitSelect(stateManager, {
      onBack: () => this.state.setScreen('title'),
      onOpenGarage: () => this.state.openModal('garage'),
      onLaunch: () => this.handlers.onStartSession(),
    });
    this.garageModal = new GarageModal(
      stateManager,
      () => this.state.closeModal(),
      (engineId, revLimit, setupSnap) => this.handlers.onPreviewEngineRev?.(engineId, revLimit, setupSnap)
    );
    this.keyConfigModal = new KeyConfigModal(
      inputManager,
      () => this.state.closeModal(),
      (msg) => this.showToast(msg),
      () => {
        // Temporarily hide modal and launch fullscreen drag-and-drop button layout editor
        this.keyConfigModal.setVisible(false);
        this.mobileControls.enterLayoutEditMode(() => {
          this.keyConfigModal.setVisible(true);
          this.keyConfigModal.render();
          this.showToast('モバイルボタン配置を保存しました');
        });
      }
    );
    this.replayModal = new ReplayModal(replayManager, {
      onCloseLibrary: () => this.state.closeModal(),
      onPlayReplay: (rep) => this.handlers.onPlayReplay?.(rep),
      onConfirmSave: () => this.handlers.onConfirmSaveReplay?.(),
      onDiscardSave: () => this.handlers.onDiscardReplay?.(),
      onCancelSave: () => this.state.closeModal(),
      onTogglePlayPause: () => this.handlers.onToggleReplayPlayPause?.(),
      onRestartPlayback: () => this.handlers.onRestartReplay?.(),
      onCycleSpeed: () => this.handlers.onCycleReplaySpeed?.(),
      onCycleCamera: () => this.handlers.onCycleCamera?.(),
      onExitPlayback: () => this.handlers.onExitReplay?.(),
      onToast: (msg) => this.showToast(msg),
    });

    this._bindTitleButtons();
    this._bindPauseButtons();
    this._bindFullscreenAndOrientation();

    this.state.on('stateChanged', () => this.syncVisibility());
    this.state.on('setupChanged', () => this.syncMachineInfo());
    this.input.onAction('bindingsChanged', (bindings) => this.hud.updateKeyHints(bindings));

    this.hud.updateKeyHints(this.input.bindings);
    this.syncMachineInfo();
    this.syncVisibility();
  }

  _bindTitleButtons() {
    document.getElementById('btn-title-start').addEventListener('click', () => {
      this.state.setScreen('circuit');
    });
    document.getElementById('btn-title-garage').addEventListener('click', () => {
      this.state.openModal('garage');
    });
    document.getElementById('btn-title-keyconfig').addEventListener('click', () => {
      this.state.openModal('keyconfig');
    });
    document.getElementById('btn-title-replays')?.addEventListener('click', () => {
      this.state.openModal('replays');
    });
  }

  _bindPauseButtons() {
    document.getElementById('btn-pause-resume').addEventListener('click', () => {
      this.state.closeModal();
    });
    document.getElementById('btn-pause-restart').addEventListener('click', () => {
      this.handlers.onRestartSession();
      this.state.closeModal();
    });
    document.getElementById('btn-pause-garage').addEventListener('click', () => {
      this.state.openModal('garage', 'pause');
    });
    document.getElementById('btn-pause-keyconfig').addEventListener('click', () => {
      this.state.openModal('keyconfig', 'pause');
    });
    document.getElementById('btn-pause-title').addEventListener('click', () => {
      this.handlers.onReturnTitle();
    });
  }

  _bindFullscreenAndOrientation() {
    this.rotateOverlay = document.getElementById('mobile-rotate-overlay');
    this.rotateDismissed = false;

    const fsBtnIds = ['btn-title-fullscreen', 'btn-circuit-fullscreen', 'btn-pause-fullscreen'];
    for (const id of fsBtnIds) {
      document.getElementById(id)?.addEventListener('click', () => this.toggleFullscreen());
    }

    document.getElementById('btn-rotate-fullscreen')?.addEventListener('click', async () => {
      await this.enterLandscapeFullscreen();
    });

    document.getElementById('btn-rotate-dismiss')?.addEventListener('click', () => {
      this.rotateDismissed = true;
      this.rotateOverlay?.classList.add('dismissed');
    });

    const syncFsState = () => {
      const isFs = this.isFullscreen();
      document.body.classList.toggle('is-fullscreen', isFs);
      const tBtn = document.getElementById('btn-title-fullscreen');
      const cBtn = document.getElementById('btn-circuit-fullscreen');
      const mBtn = document.getElementById('mob-act-fullscreen');
      if (tBtn) tBtn.textContent = isFs ? '✕ EXIT FULL' : '⛶ FULLSCREEN';
      if (cBtn) cBtn.textContent = isFs ? '✕ 終了' : '⛶ 全画面';
      if (mBtn) mBtn.textContent = isFs ? '✕' : '⛶';
    };

    document.addEventListener('fullscreenchange', syncFsState);
    document.addEventListener('webkitfullscreenchange', syncFsState);
    window.addEventListener('resize', () => {
      // Automatically clear manual portrait dismissal once user actually rotates to landscape
      if (window.innerWidth > window.innerHeight && this.rotateDismissed) {
        this.rotateDismissed = false;
        this.rotateOverlay?.classList.remove('dismissed');
      }
    });
    syncFsState();
  }

  isFullscreen() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  async enterLandscapeFullscreen() {
    const el = document.documentElement;
    const reqFs = el.requestFullscreen || el.webkitRequestFullscreen;
    if (typeof reqFs === 'function') {
      try {
        await reqFs.call(el);
        try {
          await window.screen?.orientation?.lock?.('landscape');
        } catch {
          // Some browsers/iOS disallow orientation.lock even in fullscreen
        }
        return true;
      } catch {
        this.showToast('全画面表示がブロックされました');
        return false;
      }
    }
    this.showToast('このブラウザは全画面API非対応です（ホーム画面に追加すると全画面になります）');
    return false;
  }

  async toggleFullscreen() {
    if (this.isFullscreen()) {
      const exitFs = document.exitFullscreen || document.webkitExitFullscreen;
      try {
        await exitFs?.call(document);
        window.screen?.orientation?.unlock?.();
      } catch {
        // ignore
      }
      return;
    }
    await this.enterLandscapeFullscreen();
  }

  syncMachineInfo() {
    const summary = this.state.getMachineSummaryText();
    this.elTitleCar.textContent = summary;
    this.hud.updateSessionHeader(this.state.getSessionConfig(), summary);
  }

  syncVisibility() {
    const { screen, activeModal } = this.state.getSnapshot();
    const isReplay = this.replay.isPlaying();

    this.screenTitle.classList.toggle('screen-active', screen === 'title');
    this.screenCircuit.classList.toggle('screen-active', screen === 'circuit');
    this.hud.setVisible(screen === 'driving');
    this.mobileControls.setDrivingVisible(screen === 'driving' && activeModal === null && !isReplay);

    this.modalPause.classList.toggle('hidden', activeModal !== 'pause');
    this.garageModal.setVisible(activeModal === 'garage');
    this.keyConfigModal.setVisible(activeModal === 'keyconfig');
    this.replayModal.setLibraryVisible(activeModal === 'replays');
    this.replayModal.setSaveDialogVisible(
      activeModal === 'replay_save',
      activeModal === 'replay_save' ? this.replay.getRecordingSummary() : null
    );
    this.replayModal.setPlaybackBarVisible(screen === 'driving' && isReplay);

    if (screen === 'driving' && activeModal === null) {
      if (document.activeElement && document.activeElement !== document.body) {
        document.activeElement.blur();
      }
    }

    if (screen === 'circuit') {
      this.circuitSelect.syncDetails();
    }
  }

  showToast(message) {
    const el = document.createElement('div');
    el.className = 'toast-item';
    el.textContent = message;
    this.toastContainer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 2200);
  }
}
