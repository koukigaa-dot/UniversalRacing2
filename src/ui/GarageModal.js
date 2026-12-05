import {
  BODY_COLOR_PRESETS,
  DRIVETRAINS,
  ENGINE_LAYOUTS,
  ENGINE_TYPES,
  TCS_LEVELS,
  TIRE_TYPES,
  VEHICLE_CATEGORIES,
  WHEEL_DESIGNS,
  computeHorsepowerPS,
  createDefaultCarSetup,
  createDefaultGearRatios,
  getCategoryById,
  getEngineById,
} from '../config/defaults.js';
import { getVehicleVisualSpec } from '../vehicles/VehicleModelFactory.js';

export class GarageModal {
  constructor(stateManager, onClose, onPreviewRev = null) {
    this.state = stateManager;
    this.onClose = onClose;
    this.onPreviewRev = onPreviewRev;
    this.activeTab = 'vehicle';

    this.backdrop = document.getElementById('modal-garage');
    this.bodyEl = document.getElementById('garage-body');
    this.tabsEl = document.getElementById('garage-tabs');
    this.elStatPs = document.getElementById('garage-stat-ps');
    this.elStatWeight = document.getElementById('garage-stat-weight');
    this.elStatBalance = document.getElementById('garage-stat-balance');

    document.getElementById('btn-garage-close').addEventListener('click', () => this.onClose());
    const resetBtn = document.getElementById('btn-garage-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        this.state.resetCurrentCategorySetup();
        this.render();
      });
    }

    this.tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.garage-tab');
      if (!btn) return;
      this.activeTab = btn.dataset.tab;
      for (const t of this.tabsEl.querySelectorAll('.garage-tab')) {
        t.classList.toggle('active', t.dataset.tab === this.activeTab);
      }
      this.render();
    });
  }

  setVisible(visible) {
    this.backdrop.classList.toggle('hidden', !visible);
    if (visible) this.render();
  }

  _updateHeaderStats() {
    const setup = this.state.carSetup;
    const cat = getCategoryById(setup.categoryId);
    const layout = ENGINE_LAYOUTS.find((l) => l.id === setup.engineLayout) || ENGINE_LAYOUTS[0];
    const peakPS = Math.round(computeHorsepowerPS(setup.maxTorque, setup.revLimit * 0.88));
    const fPct = Math.round(layout.frontWeightRatio * 100);
    const rPct = 100 - fPct;

    this.elStatPs.textContent = `${peakPS} PS`;
    this.elStatWeight.textContent = `${cat.baseMass.toLocaleString()} kg`;
    this.elStatBalance.textContent = `${fPct} : ${rPct}`;
  }

  render() {
    this._updateHeaderStats();
    const setup = this.state.carSetup;

    if (this.activeTab === 'vehicle') {
      this._renderVehicleTab(setup);
    } else if (this.activeTab === 'tires') {
      this._renderTiresTab(setup);
    } else if (this.activeTab === 'drivetrain') {
      this._renderDrivetrainTab(setup);
    } else if (this.activeTab === 'engine') {
      this._renderEngineTab(setup);
    } else if (this.activeTab === 'suspension') {
      this._renderSuspensionTab(setup);
    }
  }

  _renderVehicleTab(setup) {
    this.bodyEl.innerHTML = `
      <div class="garage-section">
        <div class="garage-section-title">
          <span>車種カテゴリー（全9種）</span>
          <small>車種ごとにチューニング自動保存</small>
        </div>
        <div class="option-grid-3">
          ${VEHICLE_CATEGORIES.map((v) => {
            const saved = this.state.carSetupsByCategory?.[v.id] || createDefaultCarSetup(v.id);
            return `
            <button class="choice-btn ${v.id === setup.categoryId ? 'active' : ''}" data-category="${v.id}">
              <strong>${v.name}</strong>
              <small>${v.en} · ${v.baseMass} kg · ${saved.engineTypeId} / ${saved.drivetrain} / ${saved.tireId}</small>
            </button>`;
          }).join('')}
        </div>
      </div>

      <div class="garage-section">
        <div class="garage-section-title"><span>ホイールデザイン（足回り連動・交換可能）</span></div>
        <div class="option-grid-5">
          ${WHEEL_DESIGNS.map(
            (w) => `
            <button class="choice-btn ${w.id === setup.wheelId ? 'active' : ''}" data-wheel="${w.id}">
              <strong>${w.name}</strong>
              <small>${w.spokes} Spokes</small>
            </button>`
          ).join('')}
        </div>
      </div>

      <div class="garage-section">
        <div class="garage-section-title"><span>ボディカラー</span></div>
        <div class="color-swatches">
          ${BODY_COLOR_PRESETS.map(
            (c) => `
            <button class="color-swatch ${c.hex.toLowerCase() === setup.bodyColor.toLowerCase() ? 'active' : ''}"
              title="${c.name}" style="background:${c.hex}" data-color="${c.hex}"></button>`
          ).join('')}
          <label class="color-picker-wrap">
            カスタム色:
            <input type="color" id="garage-custom-color" value="${setup.bodyColor}" />
          </label>
        </div>
      </div>
    `;

    this.bodyEl.querySelectorAll('[data-category]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.selectCategory(btn.dataset.category);
        this.render();
      });
    });

    this.bodyEl.querySelectorAll('[data-wheel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.updateCarSetup({ wheelId: btn.dataset.wheel });
        this.render();
      });
    });

    this.bodyEl.querySelectorAll('[data-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.updateCarSetup({ bodyColor: btn.dataset.color });
        this.render();
      });
    });

    const picker = this.bodyEl.querySelector('#garage-custom-color');
    picker.addEventListener('input', (e) => {
      this.state.updateCarSetup({ bodyColor: e.target.value });
    });
  }

  _renderTiresTab(setup) {
    const cat = getCategoryById(setup.categoryId);
    const maxDf = cat.maxDownforceSetting;

    this.bodyEl.innerHTML = `
      <div class="garage-section">
        <div class="garage-section-title"><span>タイヤ種類（全10種）</span></div>
        <div class="option-grid-2">
          ${TIRE_TYPES.map(
            (t) => `
            <button class="choice-btn ${t.id === setup.tireId ? 'active' : ''}" data-tire="${t.id}">
              <strong>[${t.code}] ${t.name}</strong>
              <small>DRY μ:${t.grip.toFixed(2)} · WET μ:${t.wetGrip.toFixed(2)} · 適正:${t.optTempMin}-${t.optTempMax}°C</small>
            </button>`
          ).join('')}
        </div>
      </div>

      <div class="garage-section">
        <div class="garage-section-title">
          <span>ダウンフォース設定（速度²に比例 / ドラッグ連動）</span>
          <small>上限 ${maxDf}</small>
        </div>
        <div class="slider-row">
          <span>フロント DF</span>
          <input type="range" id="sl-df-f" min="0" max="${maxDf}" step="5" value="${Math.min(setup.downforceFront, maxDf)}" />
          <span class="slider-val" id="val-df-f">${Math.min(setup.downforceFront, maxDf)}</span>
        </div>
        <div class="slider-row">
          <span>リア DF</span>
          <input type="range" id="sl-df-r" min="0" max="${maxDf}" step="5" value="${Math.min(setup.downforceRear, maxDf)}" />
          <span class="slider-val" id="val-df-r">${Math.min(setup.downforceRear, maxDf)}</span>
        </div>
      </div>
    `;

    this.bodyEl.querySelectorAll('[data-tire]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.updateCarSetup({ tireId: btn.dataset.tire });
        this.render();
      });
    });

    this._bindSlider('sl-df-f', 'val-df-f', (v) => {
      this.state.updateCarSetup({ downforceFront: Number(v) });
    });
    this._bindSlider('sl-df-r', 'val-df-r', (v) => {
      this.state.updateCarSetup({ downforceRear: Number(v) });
    });
  }

  _renderDrivetrainTab(setup) {
    this.bodyEl.innerHTML = `
      <div class="garage-section">
        <div class="garage-section-title"><span>駆動方式 &amp; シフト方式</span></div>
        <div class="option-grid-3" style="margin-bottom:10px;">
          ${DRIVETRAINS.map(
            (d) => `
            <button class="choice-btn ${d.id === setup.drivetrain ? 'active' : ''}" data-drive="${d.id}">
              <strong>${d.name}</strong>
            </button>`
          ).join('')}
        </div>
        <div class="option-grid-2">
          <button class="choice-btn ${setup.shiftMode === 'MT' ? 'active' : ''}" data-shift="MT">
            <strong>MT（マニュアル）</strong><small>任意タイミングでシフト操作</small>
          </button>
          <button class="choice-btn ${setup.shiftMode === 'AT' ? 'active' : ''}" data-shift="AT">
            <strong>AT（オートマチック）</strong><small>回転数に応じて自動変速</small>
          </button>
        </div>
      </div>

      <div class="garage-section">
        <div class="garage-section-title">
          <span>トラクションコントロール（TCS）</span>
          <small>走行中もキー操作で即時切替可能（初期キー: T）</small>
        </div>
        <div class="option-grid-6">
          ${TCS_LEVELS.map(
            (t) => `
            <button class="choice-btn ${t.level === (setup.tcsLevel ?? 2) ? 'active' : ''}" data-tcs="${t.level}">
              <strong>${t.label}</strong>
              <small>${t.short}</small>
            </button>`
          ).join('')}
        </div>
      </div>

      <div class="garage-section">
        <div class="garage-section-title"><span>トランスミッション段数（4速〜8速）</span></div>
        <div class="option-grid-5">
          ${[4, 5, 6, 7, 8]
            .map(
              (n) => `
            <button class="choice-btn ${n === setup.gearCount ? 'active' : ''}" data-gearcount="${n}">
              <strong>${n} 速</strong>
            </button>`
            )
            .join('')}
        </div>
      </div>

      <div class="garage-section">
        <div class="garage-section-title">
          <span>ギア比 &amp; ファイナルギア比セッティング</span>
          <small>各ギア右側にレブリミット到達時の理論速度を表示</small>
        </div>
        ${setup.gearRatios
          .slice(0, setup.gearCount)
          .map((ratio, i) => {
            const vSpec = getVehicleVisualSpec(setup.categoryId);
            const kmh = Math.round(
              ((setup.revLimit / (ratio * setup.finalDrive)) * 2 * Math.PI * vSpec.wheelRadius * 60) / 1000
            );
            return `
          <div class="slider-row">
            <span>${i + 1} 速ギア比</span>
            <input type="range" id="sl-gear-${i}" min="0.55" max="4.80" step="0.02" value="${ratio.toFixed(2)}" />
            <span class="slider-val" id="val-gear-${i}">${ratio.toFixed(2)} (${kmh})</span>
          </div>`;
          })
          .join('')}
        <div class="slider-row" style="border-top:1px solid rgba(255,255,255,0.1); margin-top:6px; padding-top:10px;">
          <span>ファイナルギア比</span>
          <input type="range" id="sl-final" min="2.20" max="5.80" step="0.05" value="${setup.finalDrive.toFixed(2)}" />
          <span class="slider-val" id="val-final">${setup.finalDrive.toFixed(2)}</span>
        </div>
      </div>
    `;

    this.bodyEl.querySelectorAll('[data-drive]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.updateCarSetup({ drivetrain: btn.dataset.drive });
        this.render();
      });
    });

    this.bodyEl.querySelectorAll('[data-shift]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.updateCarSetup({ shiftMode: btn.dataset.shift });
        this.render();
      });
    });

    this.bodyEl.querySelectorAll('[data-tcs]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.updateCarSetup({ tcsLevel: Number(btn.dataset.tcs) });
        this.render();
      });
    });

    this.bodyEl.querySelectorAll('[data-gearcount]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const count = Number(btn.dataset.gearcount);
        this.state.updateCarSetup({
          gearCount: count,
          gearRatios: createDefaultGearRatios(count),
        });
        this.render();
      });
    });

    const updateGearLabels = () => {
      const s = this.state.carSetup;
      const vSpec = getVehicleVisualSpec(s.categoryId);
      for (let i = 0; i < s.gearCount; i++) {
        const ratio = s.gearRatios[i];
        const kmh = Math.round(((s.revLimit / (ratio * s.finalDrive)) * 2 * Math.PI * vSpec.wheelRadius * 60) / 1000);
        const el = document.getElementById(`val-gear-${i}`);
        if (el) el.textContent = `${ratio.toFixed(2)} (${kmh})`;
      }
    };

    for (let i = 0; i < setup.gearCount; i++) {
      this._bindSlider(
        `sl-gear-${i}`,
        `val-gear-${i}`,
        (v) => {
          const ratios = [...this.state.carSetup.gearRatios];
          ratios[i] = Number(v);
          this.state.updateCarSetup({ gearRatios: ratios });
          updateGearLabels();
        },
        (v) => Number(v).toFixed(2)
      );
    }

    this._bindSlider(
      'sl-final',
      'val-final',
      (v) => {
        this.state.updateCarSetup({ finalDrive: Number(v) });
        updateGearLabels();
      },
      (v) => Number(v).toFixed(2)
    );
  }

  _renderEngineTab(setup) {
    const engine = getEngineById(setup.engineTypeId);
    const estPS = Math.round(computeHorsepowerPS(setup.maxTorque, setup.revLimit * 0.88));

    this.bodyEl.innerHTML = `
      <div class="garage-section">
        <div class="garage-section-title"><span>エンジン搭載レイアウト（前後重量配分へ動的反映）</span></div>
        <div class="option-grid-3">
          ${ENGINE_LAYOUTS.map(
            (l) => `
            <button class="choice-btn ${l.id === setup.engineLayout ? 'active' : ''}" data-layout="${l.id}">
              <strong>${l.name}</strong>
              <small>前後配分 ${Math.round(l.frontWeightRatio * 100)}:${100 - Math.round(l.frontWeightRatio * 100)}</small>
            </button>`
          ).join('')}
        </div>
      </div>

      <div class="garage-section">
        <div class="garage-section-title">
          <span>エンジン形式（全14種）</span>
          <small>1気筒排気量: 直列=水平対向(500cc) ＜ ロータリー(654cc) ＜ V型(750cc) ＜ W型(900cc)</small>
        </div>
        <div class="option-grid-3">
          ${ENGINE_TYPES.map(
            (e) => `
            <button class="choice-btn ${e.id === setup.engineTypeId ? 'active' : ''}" data-engine="${e.id}">
              <strong>[${e.id}] ${e.name}</strong>
              <small>${(e.totalDispCC / 1000).toFixed(2)}L · 上限 ${e.maxRevLimit.toLocaleString()} rpm / ${e.maxTorqueLimit} kgf·m</small>
            </button>`
          ).join('')}
        </div>
      </div>

      <div class="garage-section">
        <div class="garage-section-title">
          <span>出力チューニング</span>
          <div style="display:flex;align-items:center;gap:12px;">
            <strong id="garage-engine-ps-preview">推定最高出力: ${estPS} PS</strong>
            <button id="btn-garage-rev-test" class="gt-btn-sm gt-btn-accent" style="padding:4px 12px;font-size:0.8rem;">🔊 空ぶかし試聴 / REV TEST</button>
          </div>
        </div>
        <div class="slider-row">
          <span>レブリミット</span>
          <input type="range" id="sl-revlimit" min="5000" max="${engine.maxRevLimit}" step="100" value="${Math.min(setup.revLimit, engine.maxRevLimit)}" />
          <span class="slider-val" id="val-revlimit">${Math.min(setup.revLimit, engine.maxRevLimit)} rpm</span>
        </div>
        <div class="slider-row">
          <span>最大トルク</span>
          <input type="range" id="sl-torque" min="${engine.minTorqueLimit}" max="${engine.maxTorqueLimit}" step="1" value="${Math.min(Math.max(setup.maxTorque, engine.minTorqueLimit), engine.maxTorqueLimit)}" />
          <span class="slider-val" id="val-torque">${setup.maxTorque} kgf·m</span>
        </div>
      </div>
    `;

    this.bodyEl.querySelectorAll('[data-layout]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.updateCarSetup({ engineLayout: btn.dataset.layout });
        this.render();
      });
    });

    this.bodyEl.querySelectorAll('[data-engine]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextEng = getEngineById(btn.dataset.engine);
        this.state.updateCarSetup({
          engineTypeId: nextEng.id,
          revLimit: nextEng.defaultRevLimit,
          maxTorque: nextEng.defaultTorque,
        });
        this.render();
      });
    });

    const revTestBtn = document.getElementById('btn-garage-rev-test');
    if (revTestBtn && this.onPreviewRev) {
      revTestBtn.addEventListener('click', () => {
        this.onPreviewRev(this.state.carSetup.engineTypeId, this.state.carSetup.revLimit);
      });
    }

    const updatePreview = () => {
      const s = this.state.carSetup;
      const ps = Math.round(computeHorsepowerPS(s.maxTorque, s.revLimit * 0.88));
      const el = document.getElementById('garage-engine-ps-preview');
      if (el) el.textContent = `推定最高出力: ${ps} PS`;
      this._updateHeaderStats();
    };

    this._bindSlider(
      'sl-revlimit',
      'val-revlimit',
      (v) => {
        this.state.updateCarSetup({ revLimit: Number(v) });
        updatePreview();
      },
      (v) => `${v} rpm`
    );

    this._bindSlider(
      'sl-torque',
      'val-torque',
      (v) => {
        this.state.updateCarSetup({ maxTorque: Number(v) });
        updatePreview();
      },
      (v) => `${v} kgf·m`
    );
  }

  _renderSuspensionTab(setup) {
    const cat = getCategoryById(setup.categoryId);
    const layout = ENGINE_LAYOUTS.find((l) => l.id === setup.engineLayout) || ENGINE_LAYOUTS[0];
    const calcNmm = (freq, ratio) => {
      const mCorner = (cat.baseMass * ratio) / 2;
      const kNm = mCorner * (2 * Math.PI * freq) ** 2;
      return (kNm / 1000).toFixed(1);
    };

    this.bodyEl.innerHTML = `
      <div class="garage-section">
        <div class="garage-section-title">
          <span>サスペンション硬さ（固有振動数 Hz 一本化）</span>
          <small id="garage-spring-rate-preview">算出バネ定数: F ${calcNmm(setup.frontFreqHz, layout.frontWeightRatio)} / R ${calcNmm(setup.rearFreqHz, 1 - layout.frontWeightRatio)} N/mm</small>
        </div>
        <div class="slider-row">
          <span>フロント固有振動数</span>
          <input type="range" id="sl-freq-f" min="1.2" max="5.5" step="0.1" value="${setup.frontFreqHz.toFixed(1)}" />
          <span class="slider-val" id="val-freq-f">${setup.frontFreqHz.toFixed(1)} Hz</span>
        </div>
        <div class="slider-row">
          <span>リア固有振動数</span>
          <input type="range" id="sl-freq-r" min="1.2" max="5.5" step="0.1" value="${setup.rearFreqHz.toFixed(1)}" />
          <span class="slider-val" id="val-freq-r">${setup.rearFreqHz.toFixed(1)} Hz</span>
        </div>
      </div>

      <div class="garage-section">
        <div class="garage-section-title"><span>アライメント（キャンバー角・トー角）</span></div>
        <div class="slider-row">
          <span>フロント キャンバー角</span>
          <input type="range" id="sl-cam-f" min="-6.0" max="1.0" step="0.1" value="${setup.frontCamberDeg.toFixed(1)}" />
          <span class="slider-val" id="val-cam-f">${setup.frontCamberDeg.toFixed(1)}°</span>
        </div>
        <div class="slider-row">
          <span>リア キャンバー角</span>
          <input type="range" id="sl-cam-r" min="-6.0" max="1.0" step="0.1" value="${setup.rearCamberDeg.toFixed(1)}" />
          <span class="slider-val" id="val-cam-r">${setup.rearCamberDeg.toFixed(1)}°</span>
        </div>
        <div class="slider-row">
          <span>フロント トー角 (-OUT / +IN)</span>
          <input type="range" id="sl-toe-f" min="-1.00" max="1.00" step="0.05" value="${setup.frontToeDeg.toFixed(2)}" />
          <span class="slider-val" id="val-toe-f">${setup.frontToeDeg >= 0 ? '+' : ''}${setup.frontToeDeg.toFixed(2)}°</span>
        </div>
        <div class="slider-row">
          <span>リア トー角 (-OUT / +IN)</span>
          <input type="range" id="sl-toe-r" min="-1.00" max="1.00" step="0.05" value="${setup.rearToeDeg.toFixed(2)}" />
          <span class="slider-val" id="val-toe-r">${setup.rearToeDeg >= 0 ? '+' : ''}${setup.rearToeDeg.toFixed(2)}°</span>
        </div>
      </div>
    `;

    const updateSpringPreview = () => {
      const s = this.state.carSetup;
      const el = document.getElementById('garage-spring-rate-preview');
      if (el) {
        el.textContent = `算出バネ定数: F ${calcNmm(s.frontFreqHz, layout.frontWeightRatio)} / R ${calcNmm(s.rearFreqHz, 1 - layout.frontWeightRatio)} N/mm`;
      }
    };

    this._bindSlider('sl-freq-f', 'val-freq-f', (v) => { this.state.updateCarSetup({ frontFreqHz: Number(v) }); updateSpringPreview(); }, (v) => `${Number(v).toFixed(1)} Hz`);
    this._bindSlider('sl-freq-r', 'val-freq-r', (v) => { this.state.updateCarSetup({ rearFreqHz: Number(v) }); updateSpringPreview(); }, (v) => `${Number(v).toFixed(1)} Hz`);
    this._bindSlider('sl-cam-f', 'val-cam-f', (v) => this.state.updateCarSetup({ frontCamberDeg: Number(v) }), (v) => `${Number(v).toFixed(1)}°`);
    this._bindSlider('sl-cam-r', 'val-cam-r', (v) => this.state.updateCarSetup({ rearCamberDeg: Number(v) }), (v) => `${Number(v).toFixed(1)}°`);
    this._bindSlider('sl-toe-f', 'val-toe-f', (v) => this.state.updateCarSetup({ frontToeDeg: Number(v) }), (v) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(2)}°`);
    this._bindSlider('sl-toe-r', 'val-toe-r', (v) => this.state.updateCarSetup({ rearToeDeg: Number(v) }), (v) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(2)}°`);
  }

  _bindSlider(sliderId, valId, onChange, formatter = (v) => v) {
    const sl = document.getElementById(sliderId);
    const val = document.getElementById(valId);
    if (!sl || !val) return;
    sl.addEventListener('input', (e) => {
      val.textContent = formatter(e.target.value);
      onChange(e.target.value);
    });
  }
}
