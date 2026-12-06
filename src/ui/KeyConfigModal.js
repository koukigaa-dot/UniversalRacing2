import { KEYBIND_ACTIONS, MOBILE_LAYOUT_PRESETS } from '../config/keybinds.js';

export class KeyConfigModal {
  constructor(inputManager, onClose, onToast, onEnterMobileEdit = null) {
    this.input = inputManager;
    this.onClose = onClose;
    this.onToast = onToast;
    this.onEnterMobileEdit = onEnterMobileEdit;

    this.activeTab = 'keyboard'; // 'keyboard' | 'gamepad' | 'mobile'
    this.listeningActionId = null;
    this.visible = false;

    this.backdrop = document.getElementById('modal-keyconfig');
    this.tabsEl = document.getElementById('keyconfig-tabs');
    this.listEl = document.getElementById('keyconfig-list');
    this.noteEl = document.getElementById('keyconfig-note');

    if (this.tabsEl) {
      this.tabsEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.garage-tab');
        if (!btn) return;
        this._cancelAnyCapture();
        this.activeTab = btn.dataset.tab;
        for (const t of this.tabsEl.querySelectorAll('.garage-tab')) {
          t.classList.toggle('active', t.dataset.tab === this.activeTab);
        }
        this.render();
      });
    }

    document.getElementById('btn-keyconfig-reset').addEventListener('click', () => {
      this._cancelAnyCapture();
      if (this.activeTab === 'keyboard') {
        this.input.resetToDefaults();
        this.onToast('キーボード設定を初期設定に戻しました');
      } else if (this.activeTab === 'gamepad') {
        this.input.resetGamepadDefaults();
        this.onToast('コントローラー設定を初期設定に戻しました');
      } else {
        this.input.resetMobileDefaults();
        this.onToast('モバイル・ジャイロ設定を初期設定に戻しました');
      }
      this.render();
    });

    document.getElementById('btn-keyconfig-close').addEventListener('click', () => {
      this._cancelAnyCapture();
      this.onClose();
    });

    // Live refresh controller connection status badge while modal is open
    this.input.onAction('gamepadStatusChanged', () => {
      if (this.visible && this.activeTab === 'gamepad') {
        this.render();
      }
    });
  }

  _cancelAnyCapture() {
    this.input.cancelRebindCapture();
    this.input.cancelGamepadRebindCapture();
    this.listeningActionId = null;
  }

  setVisible(visible) {
    this.visible = Boolean(visible);
    this.backdrop.classList.toggle('hidden', !visible);
    if (visible) {
      this.render();
    } else {
      this._cancelAnyCapture();
    }
  }

  render() {
    if (this.activeTab === 'keyboard') {
      this._renderKeyboardTab();
    } else if (this.activeTab === 'gamepad') {
      this._renderGamepadTab();
    } else {
      this._renderMobileTab();
    }
  }

  _renderKeyboardTab() {
    if (this.noteEl) {
      this.noteEl.innerHTML =
        '変更したい項目のボタンをクリックしてから、割り当てたいキーを押してください（<code>Esc</code>でキャンセル）。<br />初期設定のシフトアップ <code>@</code> は、JIS配列の <code>@</code> キーおよびUS配列環境の両方で検知されます。';
    }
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

  _renderGamepadTab() {
    const gp = this.input.getActiveGamepad();
    const statusText = gp
      ? `🎮 接続中: ${gp.id.slice(0, 52)}`
      : 'コントローラー未検出（接続してどれかボタンを押すと認識されます）';

    if (this.noteEl) {
      this.noteEl.innerHTML =
        'DualSense / Xbox / 汎用ゲームパッドに対応しています。項目をクリック後、コントローラーの<strong>ボタンまたはスティック方向</strong>を入力して割り当ててください（<code>Esc</code>でキャンセル）。';
    }

    const dzPct = Math.round(this.input.gamepadDeadzone * 100);
    this.listEl.innerHTML = `
      <div class="ctrl-status-bar ${gp ? 'connected' : ''}">
        <span>${statusText}</span>
      </div>
      <div class="ctrl-inline-card">
        <div class="slider-row" style="padding:2px 0;">
          <span>スティック デッドゾーン</span>
          <input type="range" id="sl-gp-deadzone" min="2" max="30" step="1" value="${dzPct}" />
          <span class="slider-val" id="val-gp-deadzone">${dzPct}%</span>
        </div>
      </div>
    `;

    const slDz = document.getElementById('sl-gp-deadzone');
    const valDz = document.getElementById('val-gp-deadzone');
    if (slDz && valDz) {
      slDz.addEventListener('input', (e) => {
        const pct = Number(e.target.value);
        valDz.textContent = `${pct}%`;
        this.input.setGamepadDeadzone(pct / 100);
      });
    }

    for (const action of KEYBIND_ACTIONS) {
      const binding = this.input.getGamepadBinding(action.id);
      const isListening = this.listeningActionId === action.id;

      const row = document.createElement('div');
      row.className = 'keybind-row';
      row.innerHTML = `
        <div>
          <div class="keybind-label">${action.label}</div>
          <div class="keybind-sub">${action.sub}${action.analog ? ' · アナログ対応' : ''}</div>
        </div>
        <button class="keybind-btn ${isListening ? 'listening' : ''}">
          ${isListening ? 'ボタン / スティック入力待ち...' : binding.label}
        </button>
      `;

      const btn = row.querySelector('.keybind-btn');
      btn.addEventListener('click', () => {
        this.listeningActionId = action.id;
        this.render();
        this.input.startGamepadRebindCapture(action.id, (changed, newBind) => {
          this.listeningActionId = null;
          this.render();
          if (changed) {
            this.onToast(`コントローラー「${action.label}」を [ ${newBind.label} ] に設定しました`);
          }
        });
      });

      this.listEl.appendChild(row);
    }
  }

  _renderMobileTab() {
    const cfg = this.input.mobileConfig;
    const isTouch = this.input.isTouchDevice();

    if (this.noteEl) {
      this.noteEl.innerHTML =
        'スマートフォン・タブレット用のマルチタッチ操作と<strong>ジャイロ（端末傾き）ステアリング</strong>を設定できます。各ボタンは画面上で自由にドラッグ配置できます。';
    }

    const scalePct = Math.round(cfg.buttonScale * 100);
    const opacityPct = Math.round(cfg.opacity * 100);

    this.listEl.innerHTML = `
      <div class="ctrl-inline-card">
        <div class="garage-section-title" style="margin-bottom:8px;">
          <span>タッチ操作ボタンの表示</span>
          <small>${isTouch ? 'タッチ端末を検出中' : 'PC環境（テスト時は「常に表示」を選択）'}</small>
        </div>
        <div class="option-grid-3">
          <button class="choice-btn ${cfg.displayMode === 'auto' ? 'active' : ''}" data-mob-display="auto">
            <strong>自動</strong><small>スマホ・タブレット時のみ表示</small>
          </button>
          <button class="choice-btn ${cfg.displayMode === 'always' ? 'active' : ''}" data-mob-display="always">
            <strong>常に表示</strong><small>PC画面でもタッチUIを表示</small>
          </button>
          <button class="choice-btn ${cfg.displayMode === 'off' ? 'active' : ''}" data-mob-display="off">
            <strong>非表示</strong><small>タッチUIをオフ</small>
          </button>
        </div>
      </div>

      <div class="ctrl-inline-card">
        <div class="garage-section-title" style="margin-bottom:8px;">
          <span>ジャイロ操作（端末の傾きでステアリング）</span>
          <small>${cfg.gyroEnabled ? 'ON · 左右ステアボタン非表示' : 'OFF · タッチボタンで操舵'}</small>
        </div>
        <div class="option-grid-2" style="margin-bottom:8px;">
          <button class="choice-btn ${cfg.gyroEnabled ? 'active' : ''}" id="btn-mob-gyro-on">
            <strong>ジャイロ操作 ON</strong>
            <small>端末を傾けて直感的にステアリング</small>
          </button>
          <button class="choice-btn ${!cfg.gyroEnabled ? 'active' : ''}" id="btn-mob-gyro-off">
            <strong>ジャイロ操作 OFF</strong>
            <small>画面の ◀ / ▶ ボタンで操作</small>
          </button>
        </div>
        <div class="slider-row">
          <span>ジャイロ最大切れ角（感度）</span>
          <input type="range" id="sl-mob-gyro-deg" min="15" max="45" step="1" value="${cfg.gyroMaxTiltDeg}" />
          <span class="slider-val" id="val-mob-gyro-deg">${cfg.gyroMaxTiltDeg}°</span>
        </div>
        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
          <button class="gt-btn-sm" id="btn-mob-gyro-invert">${cfg.gyroInvert ? '左右反転: ON' : '左右反転: OFF'}</button>
          <button class="gt-btn-sm" id="btn-mob-gyro-cal">現在角度を中立にキャリブレーション</button>
        </div>
      </div>

      <div class="ctrl-inline-card">
        <div class="garage-section-title" style="margin-bottom:8px;">
          <span>ボタン配置プリセット &amp; 自由ドラッグ編集</span>
          <small>現在: ${cfg.presetId === 'custom' ? 'カスタム配置' : (MOBILE_LAYOUT_PRESETS[cfg.presetId]?.name || '標準')}</small>
        </div>
        <div class="option-grid-3" style="margin-bottom:10px;">
          ${Object.values(MOBILE_LAYOUT_PRESETS)
            .map(
              (p) => `
            <button class="choice-btn ${cfg.presetId === p.id ? 'active' : ''}" data-mob-preset="${p.id}">
              <strong>${p.name}</strong>
              <small>${p.desc}</small>
            </button>`
            )
            .join('')}
        </div>
        <button class="gt-btn-sm gt-btn-accent" id="btn-mob-drag-edit" style="width:100%;padding:9px 14px;margin-bottom:10px;">
          ✋ 画面上でボタン配置をドラッグ編集する
        </button>
        <div class="slider-row">
          <span>ボタンサイズ</span>
          <input type="range" id="sl-mob-scale" min="75" max="140" step="5" value="${scalePct}" />
          <span class="slider-val" id="val-mob-scale">${scalePct}%</span>
        </div>
        <div class="slider-row">
          <span>ボタン不透明度</span>
          <input type="range" id="sl-mob-opacity" min="35" max="95" step="5" value="${opacityPct}" />
          <span class="slider-val" id="val-mob-opacity">${opacityPct}%</span>
        </div>
      </div>
    `;

    this.listEl.querySelectorAll('[data-mob-display]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.input.updateMobileConfig({ displayMode: btn.dataset.mobDisplay });
        this.render();
      });
    });

    this.listEl.querySelectorAll('[data-mob-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.input.applyMobilePreset(btn.dataset.mobPreset);
        this.onToast(`ボタン配置を「${MOBILE_LAYOUT_PRESETS[btn.dataset.mobPreset].name}」に変更しました`);
        this.render();
      });
    });

    document.getElementById('btn-mob-gyro-on')?.addEventListener('click', async () => {
      const res = await this.input.enableGyro();
      if (res.ok) {
        this.onToast('ジャイロステアリングを有効化しました');
      } else {
        this.onToast(res.reason || 'ジャイロを有効化できませんでした');
      }
      this.render();
    });

    document.getElementById('btn-mob-gyro-off')?.addEventListener('click', () => {
      this.input.disableGyro();
      this.onToast('ジャイロステアリングを OFF にしました');
      this.render();
    });

    document.getElementById('btn-mob-gyro-invert')?.addEventListener('click', () => {
      this.input.updateMobileConfig({ gyroInvert: !this.input.mobileConfig.gyroInvert });
      this.render();
    });

    document.getElementById('btn-mob-gyro-cal')?.addEventListener('click', () => {
      this.input.calibrateGyro();
      this.onToast('ジャイロ中立角度を現在の姿勢にリセットしました');
    });

    document.getElementById('btn-mob-drag-edit')?.addEventListener('click', () => {
      if (this.onEnterMobileEdit) {
        this.onEnterMobileEdit();
      }
    });

    const slGyro = document.getElementById('sl-mob-gyro-deg');
    const valGyro = document.getElementById('val-mob-gyro-deg');
    if (slGyro && valGyro) {
      slGyro.addEventListener('input', (e) => {
        const deg = Number(e.target.value);
        valGyro.textContent = `${deg}°`;
        this.input.updateMobileConfig({ gyroMaxTiltDeg: deg });
      });
    }

    const slScale = document.getElementById('sl-mob-scale');
    const valScale = document.getElementById('val-mob-scale');
    if (slScale && valScale) {
      slScale.addEventListener('input', (e) => {
        const pct = Number(e.target.value);
        valScale.textContent = `${pct}%`;
        this.input.updateMobileConfig({ buttonScale: pct / 100 });
      });
    }

    const slOp = document.getElementById('sl-mob-opacity');
    const valOp = document.getElementById('val-mob-opacity');
    if (slOp && valOp) {
      slOp.addEventListener('input', (e) => {
        const pct = Number(e.target.value);
        valOp.textContent = `${pct}%`;
        this.input.updateMobileConfig({ opacity: pct / 100 });
      });
    }
  }
}
