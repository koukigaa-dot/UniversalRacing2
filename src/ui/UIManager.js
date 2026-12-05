import { CircuitSelect } from './CircuitSelect.js';
import { GarageModal } from './GarageModal.js';
import { HudController } from './HudController.js';
import { KeyConfigModal } from './KeyConfigModal.js';

export class UIManager {
  constructor(stateManager, inputManager, handlers) {
    this.state = stateManager;
    this.input = inputManager;
    this.handlers = handlers;

    this.screenTitle = document.getElementById('screen-title');
    this.screenCircuit = document.getElementById('screen-circuit');
    this.modalPause = document.getElementById('modal-pause');
    this.elTitleCar = document.getElementById('title-active-car');
    this.toastContainer = document.getElementById('toast-container');

    this.hud = new HudController();
    this.circuitSelect = new CircuitSelect(stateManager, {
      onBack: () => this.state.setScreen('title'),
      onOpenGarage: () => this.state.openModal('garage'),
      onLaunch: () => this.handlers.onStartSession(),
    });
    this.garageModal = new GarageModal(
      stateManager,
      () => this.state.closeModal(),
      (engineId, revLimit) => this.handlers.onPreviewEngineRev?.(engineId, revLimit)
    );
    this.keyConfigModal = new KeyConfigModal(
      inputManager,
      () => this.state.closeModal(),
      (msg) => this.showToast(msg)
    );

    this._bindTitleButtons();
    this._bindPauseButtons();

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

  syncMachineInfo() {
    const summary = this.state.getMachineSummaryText();
    this.elTitleCar.textContent = summary;
    this.hud.updateSessionHeader(this.state.getSessionConfig(), summary);
  }

  syncVisibility() {
    const { screen, activeModal } = this.state.getSnapshot();

    this.screenTitle.classList.toggle('screen-active', screen === 'title');
    this.screenCircuit.classList.toggle('screen-active', screen === 'circuit');
    this.hud.setVisible(screen === 'driving');

    this.modalPause.classList.toggle('hidden', activeModal !== 'pause');
    this.garageModal.setVisible(activeModal === 'garage');
    this.keyConfigModal.setVisible(activeModal === 'keyconfig');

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
