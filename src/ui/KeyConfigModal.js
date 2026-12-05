import { KEYBIND_ACTIONS } from '../config/keybinds.js';

export class KeyConfigModal {
  constructor(inputManager, onClose, onToast) {
    this.input = inputManager;
    this.onClose = onClose;
    this.onToast = onToast;
    this.listeningActionId = null;

    this.backdrop = document.getElementById('modal-keyconfig');
    this.listEl = document.getElementById('keyconfig-list');

    document.getElementById('btn-keyconfig-reset').addEventListener('click', () => {
      this.input.cancelRebindCapture();
      this.listeningActionId = null;
      this.input.resetToDefaults();
      this.render();
      this.onToast('キーコンフィグを初期設定に戻しました');
    });

    document.getElementById('btn-keyconfig-close').addEventListener('click', () => {
      this.input.cancelRebindCapture();
      this.listeningActionId = null;
      this.onClose();
    });
  }

  setVisible(visible) {
    this.backdrop.classList.toggle('hidden', !visible);
    if (visible) {
      this.render();
    } else {
      this.input.cancelRebindCapture();
      this.listeningActionId = null;
    }
  }

  render() {
    this.listEl.innerHTML = '';
    for (const action of KEYBIND_ACTIONS) {
      const binding = this.input.getBinding(action.id);
      const isListening = this.listeningActionId === action.id;

      const row = document.createElement('div');
      row.className = 'keybind-row';
      row.innerHTML = `
        <div>
          <div class="keybind-label">${action.label}</div>
          <div class="keybind-sub">${action.sub}</div>
        </div>
        <button class="keybind-btn ${isListening ? 'listening' : ''}">
          ${isListening ? 'キーを入力...' : binding.label}
        </button>
      `;

      const btn = row.querySelector('.keybind-btn');
      btn.addEventListener('click', () => {
        this.listeningActionId = action.id;
        this.render();
        this.input.startRebindCapture(action.id, (changed, newBind) => {
          this.listeningActionId = null;
          this.render();
          if (changed) {
            this.onToast(`「${action.label}」を [ ${newBind.label} ] に設定しました`);
          }
        });
      });

      this.listEl.appendChild(row);
    }
  }
}
