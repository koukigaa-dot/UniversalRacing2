import {
  ASPIRATION_TYPES,
  BODY_COLOR_PRESETS,
  DRIVETRAINS,
  ENGINE_LAYOUTS,
  ENGINE_TYPES,
  SUPERCHARGER_SPEC,
  TCS_LEVELS,
  TIRE_TYPES,
  TRANSMISSION_TYPES,
  TURBO_TYPES,
  VEHICLE_CATEGORIES,
  WHEEL_DESIGNS,
  computeEngineDynoCurve,
  createDefaultCarSetup,
  createDefaultGearRatios,
  getCategoryById,
  getDefaultBoostBar,
  getEngineById,
  getMaxBoostBar,
  getTransmissionById,
  getTurboById,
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
    const dyno = computeEngineDynoCurve(setup, 60);
    const peakPS = Math.round(dyno.peakPowerPS);
    const fPct = Math.round(layout.frontWeightRatio * 100);
    const rPct = 100 - fPct;

    this.elStatPs.textContent = `${peakPS.toLocaleString()} PS`;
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
          <span>車種カテゴリー（全10種）</span>
          <small>車種ごとにチューニング自動保存</small>
        </div>
        <div class="option-grid-3">
          ${VEHICLE_CATEGORIES.map((v) => {
            const saved = this.state.carSetupsByCategory?.[v.id] || createDefaultCarSetup(v.id);
            return `
            <button class="choice-btn ${v.id === setup.categoryId ? 'active' : ''}" data-category="${v.id}">
              <strong>${v.name}</strong>
              <small>${v.en} · ${v.baseMass} kg · ${saved.engineTypeId} ${saved.aspiration || 'NA'} / ${saved.drivetrain} / ${saved.tireId}</small>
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
          <small>上限 ${maxDf}${cat.fanSuctionN ? ` · ファン吸引 +${Math.round(cat.fanSuctionN / 9.80665).toLocaleString()} kgf` : ''}</small>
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
    const txType = setup.transmissionType || 'SCT';
    const txSpec = getTransmissionById(txType);
    const isCvt = txType === 'CVT';
    const vSpec = getVehicleVisualSpec(setup.categoryId);
    const cvtTopKmh = Math.round(
      ((setup.revLimit / ((txSpec.minRatio || 0.58) * setup.finalDrive)) * 2 * Math.PI * vSpec.wheelRadius * 60) / 1000
    );

    this.bodyEl.innerHTML = `
      <div class="garage-section">
        <div class="garage-section-title"><span>駆動方式</span></div>
        <div class="option-grid-3">
          ${DRIVETRAINS.map(
            (d) => `
            <button class="choice-btn ${d.id === setup.drivetrain ? 'active' : ''}" data-drive="${d.id}">
              <strong>${d.name}</strong>
            </button>`
          ).join('')}
        </div>
      </div>

      <div class="garage-section">
        <div class="garage-section-title">
          <span>トランスミッション形式（SCT / DCT / CVT）</span>
          <small>SCT / DCT を選択すると AT / MT の操作方式を選べます</small>
        </div>
        <div class="option-grid-3" style="margin-bottom:10px;">
          ${TRANSMISSION_TYPES.map(
            (tx) => `
            <button class="choice-btn ${tx.id === txType ? 'active' : ''}" data-txtype="${tx.id}">
              <strong>${tx.name}</strong>
              <small>${tx.desc}</small>
            </button>`
          ).join('')}
        </div>
        ${
          !isCvt
            ? `
        <div class="garage-section-title" style="margin-bottom:6px;font-size:0.8rem;">
          <span>シフト操作方式（${txType}）</span>
          <small>${txType === 'SCT' ? 'シフト時 0.22秒 の変速ラグ発生' : 'シフト時 0.035秒 の超高速シームレス変速'}</small>
        </div>
        <div class="option-grid-2">
          <button class="choice-btn ${setup.shiftMode === 'MT' ? 'active' : ''}" data-shift="MT">
            <strong>MT（マニュアル）</strong><small>任意タイミングでシフト操作（${txType}）</small>
          </button>
          <button class="choice-btn ${setup.shiftMode === 'AT' ? 'active' : ''}" data-shift="AT">
            <strong>AT（オートマチック）</strong><small>回転数に応じて自動変速（${txType}）</small>
          </button>
        </div>`
            : `<div class="aspiration-note">CVT（無段変速機）：変速ショック・ラグゼロの自動無段変速専用です。アクセル全開時は最高出力回転数付近を維持してシームレスに加速します（変速比 ${(txSpec.maxRatio || 3.45).toFixed(2)} 〜 ${(txSpec.minRatio || 0.58).toFixed(2)}）。</div>`
        }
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

      ${
        !isCvt
          ? `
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
      </div>`
          : `
      <div class="garage-section">
        <div class="garage-section-title">
          <span>CVT ファイナルギア比セッティング</span>
          <small id="val-cvt-top">オーバードライブ理論最高速: ${cvtTopKmh} km/h</small>
        </div>
        <div class="slider-row">
          <span>ファイナルギア比</span>
          <input type="range" id="sl-final" min="2.20" max="5.80" step="0.05" value="${setup.finalDrive.toFixed(2)}" />
          <span class="slider-val" id="val-final">${setup.finalDrive.toFixed(2)}</span>
        </div>
      </div>`
      }
    `;

    this.bodyEl.querySelectorAll('[data-drive]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.updateCarSetup({ drivetrain: btn.dataset.drive });
        this.render();
      });
    });

    this.bodyEl.querySelectorAll('[data-txtype]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTx = btn.dataset.txtype;
        const patch = { transmissionType: nextTx };
        if (nextTx === 'CVT') patch.shiftMode = 'AT';
        this.state.updateCarSetup(patch);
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
      const vs = getVehicleVisualSpec(s.categoryId);
      if (s.transmissionType === 'CVT') {
        const elCvt = document.getElementById('val-cvt-top');
        if (elCvt) {
          const minR = getTransmissionById('CVT').minRatio || 0.58;
          const kmh = Math.round(((s.revLimit / (minR * s.finalDrive)) * 2 * Math.PI * vs.wheelRadius * 60) / 1000);
          elCvt.textContent = `オーバードライブ理論最高速: ${kmh} km/h`;
        }
        return;
      }
      for (let i = 0; i < s.gearCount; i++) {
        const ratio = s.gearRatios[i];
        const kmh = Math.round(((s.revLimit / (ratio * s.finalDrive)) * 2 * Math.PI * vs.wheelRadius * 60) / 1000);
        const el = document.getElementById(`val-gear-${i}`);
        if (el) el.textContent = `${ratio.toFixed(2)} (${kmh})`;
      }
    };

    if (!isCvt) {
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
    const asp = setup.aspiration || 'NA';
    const turboType = setup.turboType || 'mid';
    const maxBoostBar = getMaxBoostBar(asp, turboType);
    const curBoostBar = asp === 'NA' ? 0 : Math.min(maxBoostBar, Math.max(0.2, setup.boostBar ?? getDefaultBoostBar(asp, turboType)));
    const dyno = computeEngineDynoCurve(setup);
    const aspBadgeText =
      asp === 'NA'
        ? 'NA · 0.00 bar'
        : asp === 'SC'
          ? `SC · ${curBoostBar.toFixed(2)} bar`
          : `TB ${getTurboById(turboType).name.replace('ターボ', '')} · ${curBoostBar.toFixed(2)} bar`;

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
          <small>1気筒排気量が大きいほど低回転型: 直列=水平対向(500cc) ＜ ロータリー(654cc) ＜ V型(750cc) ＜ W型(900cc)</small>
        </div>
        <div class="option-grid-3">
          ${ENGINE_TYPES.map(
            (e) => `
            <button class="choice-btn ${e.id === setup.engineTypeId ? 'active' : ''}" data-engine="${e.id}">
              <strong>[${e.id}] ${e.name}</strong>
              <small>${(e.totalDispCC / 1000).toFixed(2)}L (${e.dispPerCyl}cc/気筒) · 上限 ${e.maxRevLimit.toLocaleString()} rpm</small>
            </button>`
          ).join('')}
        </div>
      </div>

      <div class="garage-section">
        <div class="garage-section-title">
          <span>吸気形式 &amp; 過給器（NA / TB / SC）</span>
          <small>吸気形式ごとにトルク曲線・過給レスポンス・エンジン音が変化</small>
        </div>
        <div class="option-grid-3">
          ${ASPIRATION_TYPES.map(
            (a) => `
            <button class="choice-btn ${a.id === asp ? 'active' : ''}" data-aspiration="${a.id}">
              <strong>${a.name}</strong>
              <small>${a.desc}</small>
            </button>`
          ).join('')}
        </div>

        ${
          asp === 'TB'
            ? `
        <div style="margin-top:10px;">
          <div class="garage-section-title" style="margin-bottom:6px;font-size:0.8rem;">
            <span>ターボチャージャー特性（高回転型ほど最大ブースト圧アップ）</span>
            <small>低回転型 1.20 / 中回転型 2.00 / 高回転型 3.00 bar</small>
          </div>
          <div class="option-grid-3">
            ${TURBO_TYPES.map(
              (t) => `
              <button class="choice-btn ${t.id === turboType ? 'active' : ''}" data-turbotype="${t.id}">
                <strong>${t.name}</strong>
                <small>${t.desc}</small>
              </button>`
            ).join('')}
          </div>
        </div>`
            : ''
        }

        ${
          asp !== 'NA'
            ? `
        <div class="slider-row" style="margin-top:8px;border-top:1px solid rgba(255,255,255,0.08);padding-top:10px;">
          <span>ブースト圧（上限 ${maxBoostBar.toFixed(2)} bar）</span>
          <input type="range" id="sl-boost" min="0.20" max="${maxBoostBar.toFixed(2)}" step="0.05" value="${curBoostBar.toFixed(2)}" />
          <span class="slider-val" id="val-boost">${curBoostBar.toFixed(2)} bar</span>
        </div>`
            : `<div class="aspiration-note">自然吸気（NA）：過給なし（0.00 bar）。ラグゼロのダイレクトな吹け上がりと澄んだ吸排気サウンドを発揮します。</div>`
        }
      </div>

      <div class="garage-section">
        <div class="garage-section-title">
          <span>出力チューニング &amp; エンジン出力曲線</span>
          <div style="display:flex;align-items:center;gap:12px;">
            <button id="btn-garage-rev-test" class="gt-btn-sm gt-btn-accent" style="padding:4px 12px;font-size:0.8rem;">🔊 空ぶかし試聴 / REV TEST</button>
          </div>
        </div>
        <div class="slider-row">
          <span>レブリミット</span>
          <input type="range" id="sl-revlimit" min="5000" max="${engine.maxRevLimit}" step="100" value="${Math.min(setup.revLimit, engine.maxRevLimit)}" />
          <span class="slider-val" id="val-revlimit">${Math.min(setup.revLimit, engine.maxRevLimit)} rpm</span>
        </div>
        <div class="slider-row">
          <span>ベース最大トルク（NA基準）</span>
          <input type="range" id="sl-torque" min="${engine.minTorqueLimit}" max="${engine.maxTorqueLimit}" step="1" value="${Math.min(Math.max(setup.maxTorque, engine.minTorqueLimit), engine.maxTorqueLimit)}" />
          <span class="slider-val" id="val-torque">${setup.maxTorque} kgf·m</span>
        </div>

        <div class="dyno-panel">
          <div class="dyno-peaks-row">
            <div class="dyno-peak-chip">
              <span class="dyno-dot ps"></span>
              <span>最高出力</span>
              <strong class="dyno-peak-val ps" id="dyno-peak-ps">${Math.round(dyno.peakPowerPS).toLocaleString()} PS</strong>
              <span class="dyno-peak-rpm" id="dyno-peak-ps-rpm">@ ${dyno.peakPowerRpm.toLocaleString()} rpm</span>
            </div>
            <div class="dyno-peak-chip">
              <span class="dyno-dot tq"></span>
              <span>最大トルク</span>
              <strong class="dyno-peak-val tq" id="dyno-peak-tq">${dyno.peakTorqueKgfm.toFixed(1)} kgf·m</strong>
              <span class="dyno-peak-rpm" id="dyno-peak-tq-rpm">@ ${dyno.peakTorqueRpm.toLocaleString()} rpm</span>
            </div>
            <span class="dyno-boost-badge" id="dyno-boost-badge">${aspBadgeText}</span>
          </div>
          <div class="dyno-canvas-wrap">
            <canvas id="garage-dyno-canvas" width="760" height="220"></canvas>
          </div>
        </div>
      </div>
    `;

    this._drawEngineDynoChart(setup, dyno);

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

    this.bodyEl.querySelectorAll('[data-aspiration]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextAsp = btn.dataset.aspiration;
        const curTurbo = this.state.carSetup.turboType || 'mid';
        const nextBoost = nextAsp === 'NA' ? 0 : getDefaultBoostBar(nextAsp, curTurbo);
        this.state.updateCarSetup({
          aspiration: nextAsp,
          boostBar: nextBoost,
        });
        this.render();
      });
    });

    this.bodyEl.querySelectorAll('[data-turbotype]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTurbo = btn.dataset.turbotype;
        const tbSpec = getTurboById(nextTurbo);
        const curBoost = this.state.carSetup.boostBar || tbSpec.defaultBoostBar;
        const nextBoost = Math.min(tbSpec.maxBoostBar, Math.max(0.2, Math.min(curBoost, tbSpec.maxBoostBar)));
        this.state.updateCarSetup({
          aspiration: 'TB',
          turboType: nextTurbo,
          boostBar: Math.round((curBoost > tbSpec.maxBoostBar ? tbSpec.maxBoostBar : tbSpec.defaultBoostBar) * 20) / 20 || nextBoost,
        });
        this.render();
      });
    });

    const revTestBtn = document.getElementById('btn-garage-rev-test');
    if (revTestBtn && this.onPreviewRev) {
      revTestBtn.addEventListener('click', () => {
        const s = this.state.carSetup;
        this.onPreviewRev(s.engineTypeId, s.revLimit, s);
      });
    }

    const updateDynoPreview = () => {
      const s = this.state.carSetup;
      const nextDyno = computeEngineDynoCurve(s);
      const elPs = document.getElementById('dyno-peak-ps');
      const elPsRpm = document.getElementById('dyno-peak-ps-rpm');
      const elTq = document.getElementById('dyno-peak-tq');
      const elTqRpm = document.getElementById('dyno-peak-tq-rpm');
      const elBadge = document.getElementById('dyno-boost-badge');
      if (elPs) elPs.textContent = `${Math.round(nextDyno.peakPowerPS).toLocaleString()} PS`;
      if (elPsRpm) elPsRpm.textContent = `@ ${nextDyno.peakPowerRpm.toLocaleString()} rpm`;
      if (elTq) elTq.textContent = `${nextDyno.peakTorqueKgfm.toFixed(1)} kgf·m`;
      if (elTqRpm) elTqRpm.textContent = `@ ${nextDyno.peakTorqueRpm.toLocaleString()} rpm`;
      if (elBadge) {
        const a = s.aspiration || 'NA';
        elBadge.textContent =
          a === 'NA'
            ? 'NA · 0.00 bar'
            : a === 'SC'
              ? `SC · ${(s.boostBar || 0).toFixed(2)} bar`
              : `TB ${getTurboById(s.turboType).name.replace('ターボ', '')} · ${(s.boostBar || 0).toFixed(2)} bar`;
      }
      this._drawEngineDynoChart(s, nextDyno);
      this._updateHeaderStats();
    };

    if (asp !== 'NA') {
      this._bindSlider(
        'sl-boost',
        'val-boost',
        (v) => {
          this.state.updateCarSetup({ boostBar: Number(v) });
          updateDynoPreview();
        },
        (v) => `${Number(v).toFixed(2)} bar`
      );
    }

    this._bindSlider(
      'sl-revlimit',
      'val-revlimit',
      (v) => {
        this.state.updateCarSetup({ revLimit: Number(v) });
        updateDynoPreview();
      },
      (v) => `${v} rpm`
    );

    this._bindSlider(
      'sl-torque',
      'val-torque',
      (v) => {
        this.state.updateCarSetup({ maxTorque: Number(v) });
        updateDynoPreview();
      },
      (v) => `${v} kgf·m`
    );
  }

  _drawEngineDynoChart(setup, dyno) {
    const canvas = document.getElementById('garage-dyno-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = canvas.clientWidth || 740;
    const cssH = canvas.clientHeight || 220;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const W = cssW;
    const H = cssH;
    const padL = 54;
    const padR = 56;
    const padT = 22;
    const padB = 30;
    const plotW = Math.max(100, W - padL - padR);
    const plotH = Math.max(80, H - padT - padB);

    ctx.clearRect(0, 0, W, H);

    const minRpm = dyno.minRpm;
    const maxRpm = dyno.maxRpm;
    const rpmSpan = Math.max(1000, maxRpm - minRpm);

    // Compute clean rounded Y-axis ceilings
    const niceCeil = (val) => {
      if (val <= 10) return 10;
      const mag = Math.pow(10, Math.floor(Math.log10(val)));
      const norm = val / mag;
      const step = norm <= 1.2 ? 1.2 : norm <= 1.5 ? 1.5 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 3 ? 3 : norm <= 4 ? 4 : norm <= 5 ? 5 : norm <= 6 ? 6 : norm <= 8 ? 8 : 10;
      return Math.ceil((val * 1.12) / (mag * (step / 4))) * (mag * (step / 4));
    };

    const maxPsAxis = niceCeil(Math.max(50, dyno.peakPowerPS));
    const maxTqAxis = niceCeil(Math.max(15, dyno.peakTorqueKgfm));

    const toX = (rpm) => padL + ((rpm - minRpm) / rpmSpan) * plotW;
    const toYPs = (ps) => padT + plotH - (ps / maxPsAxis) * plotH;
    const toYTq = (tq) => padT + plotH - (tq / maxTqAxis) * plotH;

    // Background plot area
    ctx.fillStyle = 'rgba(13, 20, 34, 0.85)';
    ctx.fillRect(padL, padT, plotW, plotH);

    // Horizontal grid lines (4 intervals) + Left (PS) & Right (kgf·m) axis labels
    ctx.font = '600 11px Rajdhani, Inter, sans-serif';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padT + (plotH * i) / 4;
      ctx.strokeStyle = i === 4 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();

      const psVal = Math.round(maxPsAxis * (1 - i / 4));
      const tqVal = maxTqAxis * (1 - i / 4);
      ctx.fillStyle = '#38bdf8';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${psVal}`, padL - 7, y);

      ctx.fillStyle = '#fbbf24';
      ctx.textAlign = 'left';
      ctx.fillText(tqVal >= 100 ? `${Math.round(tqVal)}` : tqVal.toFixed(1), padL + plotW + 7, y);
    }

    // Axis titles
    ctx.font = '700 10px Inter, Noto Sans JP, sans-serif';
    ctx.fillStyle = '#38bdf8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('PS (馬力)', 4, 4);

    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'right';
    ctx.fillText('kgf·m (トルク)', W - 4, 4);

    // Vertical RPM grid ticks
    const rpmStep = rpmSpan > 9000 ? 2000 : 1000;
    const firstTick = Math.ceil(minRpm / rpmStep) * rpmStep;
    ctx.font = '600 11px Rajdhani, Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let r = firstTick; r <= maxRpm; r += rpmStep) {
      const x = toX(r);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();

      ctx.fillStyle = 'rgba(210, 224, 245, 0.72)';
      ctx.fillText(`${(r / 1000).toFixed(r % 1000 === 0 ? 0 : 1)}k`, x, padT + plotH + 6);
    }
    ctx.fillStyle = 'rgba(180, 198, 225, 0.58)';
    ctx.textAlign = 'right';
    ctx.fillText('RPM', padL + plotW, padT + plotH + 17);

    // Redline marker on right border
    ctx.strokeStyle = 'rgba(230, 25, 46, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padL + plotW, padT);
    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.stroke();

    const pts = dyno.points;
    if (pts.length < 2) return;

    // Subtle gradient fill under Horsepower curve
    const gradPs = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    gradPs.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
    gradPs.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
    ctx.beginPath();
    ctx.moveTo(toX(pts[0].rpm), padT + plotH);
    for (const p of pts) ctx.lineTo(toX(p.rpm), toYPs(p.powerPS));
    ctx.lineTo(toX(pts[pts.length - 1].rpm), padT + plotH);
    ctx.closePath();
    ctx.fillStyle = gradPs;
    ctx.fill();

    // Draw Torque curve (Amber)
    ctx.beginPath();
    pts.forEach((p, idx) => {
      const x = toX(p.rpm);
      const y = toYTq(p.torqueKgfm);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Draw Horsepower curve (Cyan)
    ctx.beginPath();
    pts.forEach((p, idx) => {
      const x = toX(p.rpm);
      const y = toYPs(p.powerPS);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Draw Peak Markers (dashed vertical line + glowing dot + callout pill)
    const drawPeakMarker = (rpm, val, yPos, color, labelText, preferBelow = false) => {
      const x = toX(rpm);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, yPos);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      ctx.restore();

      // Glowing peak dot
      ctx.beginPath();
      ctx.arc(x, yPos, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#090e1a';
      ctx.stroke();

      // Callout pill positioned cleanly within chart bounds
      ctx.font = '700 11px Rajdhani, Inter, sans-serif';
      const tw = ctx.measureText(labelText).width;
      const boxW = tw + 12;
      const boxH = 18;
      let bx = x - boxW * 0.5;
      bx = Math.max(padL + 3, Math.min(padL + plotW - boxW - 3, bx));
      let by = preferBelow ? yPos + 10 : yPos - boxH - 9;
      if (by < padT + 2) by = yPos + 10;
      if (by + boxH > padT + plotH - 2) by = yPos - boxH - 9;

      ctx.fillStyle = 'rgba(7, 11, 20, 0.88)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, bx + boxW * 0.5, by + boxH * 0.5 + 0.5);
    };

    const yPeakPs = toYPs(dyno.peakPowerPS);
    const yPeakTq = toYTq(dyno.peakTorqueKgfm);
    const peaksClose = Math.abs(toX(dyno.peakPowerRpm) - toX(dyno.peakTorqueRpm)) < 120 && Math.abs(yPeakPs - yPeakTq) < 34;

    drawPeakMarker(
      dyno.peakTorqueRpm,
      dyno.peakTorqueKgfm,
      yPeakTq,
      '#fbbf24',
      `${dyno.peakTorqueKgfm.toFixed(1)} kgf·m @ ${dyno.peakTorqueRpm.toLocaleString()}`,
      peaksClose // push torque label below if peaks are visually close
    );
    drawPeakMarker(
      dyno.peakPowerRpm,
      dyno.peakPowerPS,
      yPeakPs,
      '#38bdf8',
      `${Math.round(dyno.peakPowerPS)} PS @ ${dyno.peakPowerRpm.toLocaleString()}`,
      false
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

    const brakePct = Math.round(setup.brakePowerPct ?? 100);
    const calcBrakeNm = (pct) => Math.round(cat.baseMass * (cat.brakeTorquePerKg || 4.4) * (pct / 100));

    this.bodyEl.innerHTML = `
      <div class="garage-section">
        <div class="garage-section-title">
          <span>ブレーキ性能（制動力調整 50%〜200%）</span>
          <small id="garage-brake-torque-preview">最大制動トルク: ${calcBrakeNm(brakePct).toLocaleString()} N·m（標準比 ${brakePct}%）</small>
        </div>
        <div class="slider-row">
          <span>ブレーキ性能</span>
          <input type="range" id="sl-brake-pct" min="50" max="200" step="5" value="${brakePct}" />
          <span class="slider-val" id="val-brake-pct">${brakePct}%</span>
        </div>
      </div>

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

    const updateBrakePreview = () => {
      const pct = Math.round(this.state.carSetup.brakePowerPct ?? 100);
      const el = document.getElementById('garage-brake-torque-preview');
      if (el) {
        el.textContent = `最大制動トルク: ${calcBrakeNm(pct).toLocaleString()} N·m（標準比 ${pct}%）`;
      }
    };

    this._bindSlider(
      'sl-brake-pct',
      'val-brake-pct',
      (v) => {
        this.state.updateCarSetup({ brakePowerPct: Number(v) });
        updateBrakePreview();
      },
      (v) => `${Math.round(Number(v))}%`
    );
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
