import { buildTrackSamples } from '../circuits/CircuitData.js';
import {
  CIRCUITS,
  VEHICLE_CATEGORIES,
  WEATHER_PRESETS,
  getCategoryById,
  getWeatherById,
} from '../config/defaults.js';

function formatLapTime(sec) {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(3).padStart(6, '0');
  return `${m}:${s}`;
}

function formatRecordedDateTime(isoStr) {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '--/-- --:--';
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}/${mo}/${day} ${hh}:${mm}`;
}

export class CircuitSelect {
  constructor(stateManager, callbacks) {
    this.state = stateManager;
    this.callbacks = callbacks;

    this.gridEl = document.getElementById('circuit-grid');
    this.weatherEl = document.getElementById('weather-options');
    this.layoutWrapEl = document.getElementById('layout-selector-wrap');
    this.layoutBtnsEl = document.getElementById('layout-selector-buttons');

    this.elCountry = document.getElementById('detail-circuit-country');
    this.elFeature = document.getElementById('detail-circuit-feature');
    this.elName = document.getElementById('detail-circuit-name');
    this.elEn = document.getElementById('detail-circuit-en');
    this.elLength = document.getElementById('detail-length');
    this.elElevation = document.getElementById('detail-elevation');
    this.elCorners = document.getElementById('detail-corners');
    this.elDesc = document.getElementById('detail-description');
    this.elSurfaceMu = document.getElementById('detail-surface-mu');
    this.previewCanvas = document.getElementById('circuit-preview-canvas');

    this.elOverallCount = document.getElementById('ranking-overall-count');
    this.elOverallList = document.getElementById('ranking-overall-list');
    this.elCategoryTitle = document.getElementById('ranking-category-title');
    this.elCategoryCount = document.getElementById('ranking-category-count');
    this.elCategoryTabs = document.getElementById('ranking-category-tabs');
    this.elCategoryList = document.getElementById('ranking-category-list');

    this.rightRibbonEl = document.getElementById('circuit-right-ribbon');
    this.tabOverviewEl = document.getElementById('circuit-tab-overview');
    this.tabRankingEl = document.getElementById('circuit-tab-ranking');
    this.rankingRibbonEl = document.getElementById('circuit-ranking-ribbon');
    this.rankingOverallPaneEl = document.getElementById('ranking-pane-overall');
    this.rankingCategoryPaneEl = document.getElementById('ranking-pane-category');

    this.activeRightTab = 'overview';
    this.activeRankingTab = 'overall';
    this.selectedRankingCategoryId = this.state.carSetup.categoryId;

    document.getElementById('btn-circuit-back').addEventListener('click', () => this.callbacks.onBack());
    document.getElementById('btn-circuit-garage').addEventListener('click', () => this.callbacks.onOpenGarage());
    document.getElementById('btn-circuit-launch').addEventListener('click', () => this.callbacks.onLaunch());

    if (this.rightRibbonEl) {
      this.rightRibbonEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-right-tab]');
        if (!btn) return;
        this._setRightTab(btn.dataset.rightTab);
      });
    }

    if (this.rankingRibbonEl) {
      this.rankingRibbonEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-rank-tab]');
        if (!btn) return;
        this._setRankingTab(btn.dataset.rankTab);
      });
    }

    this.state.on('setupChanged', (setup) => {
      this.selectedRankingCategoryId = setup.categoryId;
      this.syncDetails();
    });
    this.state.on('recordsChanged', () => this.syncDetails());

    this._renderCircuitList();
    this._renderWeatherButtons();
    this._setRightTab('overview');
    this._setRankingTab('overall');
    this.syncDetails();
  }

  _setRightTab(tabId) {
    this.activeRightTab = tabId === 'ranking' ? 'ranking' : 'overview';
    if (this.tabOverviewEl) this.tabOverviewEl.classList.toggle('hidden', this.activeRightTab !== 'overview');
    if (this.tabRankingEl) this.tabRankingEl.classList.toggle('hidden', this.activeRightTab !== 'ranking');
    if (this.rightRibbonEl) {
      for (const btn of this.rightRibbonEl.querySelectorAll('[data-right-tab]')) {
        btn.classList.toggle('active', btn.dataset.rightTab === this.activeRightTab);
      }
    }
  }

  _setRankingTab(tabId) {
    this.activeRankingTab = tabId === 'category' ? 'category' : 'overall';
    if (this.rankingOverallPaneEl) {
      this.rankingOverallPaneEl.classList.toggle('hidden', this.activeRankingTab !== 'overall');
    }
    if (this.rankingCategoryPaneEl) {
      this.rankingCategoryPaneEl.classList.toggle('hidden', this.activeRankingTab !== 'category');
    }
    if (this.rankingRibbonEl) {
      for (const btn of this.rankingRibbonEl.querySelectorAll('[data-rank-tab]')) {
        btn.classList.toggle('active', btn.dataset.rankTab === this.activeRankingTab);
      }
    }
  }

  _renderCircuitList() {
    this.gridEl.innerHTML = '';
    for (const circuit of CIRCUITS) {
      const btn = document.createElement('button');
      btn.className = 'circuit-card';
      btn.dataset.id = circuit.id;
      const layoutBadge = circuit.layouts.length > 1 ? `${circuit.layouts.length} LAYOUTS` : `${circuit.layouts[0].lengthM.toLocaleString()} m`;
      btn.innerHTML = `
        <div class="circuit-card-top">
          <span>${circuit.country}</span>
          <span>${layoutBadge}</span>
        </div>
        <div class="circuit-card-name">${circuit.name}</div>
        <div class="circuit-card-meta">
          <span>${circuit.feature}</span>
          <span class="circuit-card-best" data-best-for="${circuit.id}"></span>
        </div>
      `;
      btn.addEventListener('click', () => {
        this.state.selectCircuit(circuit.id);
        this.syncDetails();
      });
      this.gridEl.appendChild(btn);
    }
  }

  _renderWeatherButtons() {
    this.weatherEl.innerHTML = '';
    for (const w of WEATHER_PRESETS) {
      const btn = document.createElement('button');
      btn.className = 'weather-btn';
      btn.dataset.id = w.id;
      btn.innerHTML = `<span>${w.icon} ${w.name}</span><small>μ ${w.surfaceMu.toFixed(2)}</small>`;
      btn.addEventListener('click', () => {
        this.state.selectWeather(w.id);
        this.syncDetails();
      });
      this.weatherEl.appendChild(btn);
    }
  }

  syncDetails() {
    const { circuit, layout, weather } = this.state.getSessionConfig();

    // Active card highlight
    for (const card of this.gridEl.querySelectorAll('.circuit-card')) {
      card.classList.toggle('selected', card.dataset.id === circuit.id);
    }

    // Active weather highlight
    for (const btn of this.weatherEl.querySelectorAll('.weather-btn')) {
      btn.classList.toggle('active', btn.dataset.id === weather.id);
    }

    this.elCountry.textContent = circuit.country;
    this.elFeature.textContent = circuit.feature;
    this.elName.textContent = circuit.name;
    this.elEn.textContent = circuit.en;
    this.elLength.textContent = `${layout.lengthM.toLocaleString()} m`;
    this.elElevation.textContent = `${layout.elevationM.toFixed(1)} m`;
    this.elCorners.textContent = String(layout.corners);
    this.elDesc.textContent = layout.description;
    this.elSurfaceMu.textContent = `${weather.surfaceMu.toFixed(2)} (${weather.name})`;

    // Sub-layout buttons for multi-layout venues (Nurburgring 3 layouts)
    if (circuit.layouts.length > 1) {
      this.layoutWrapEl.classList.remove('hidden');
      this.layoutBtnsEl.innerHTML = '';
      for (const l of circuit.layouts) {
        const b = document.createElement('button');
        b.className = `seg-btn ${l.id === layout.id ? 'active' : ''}`;
        b.textContent = l.name.split(' ')[0];
        b.addEventListener('click', () => {
          this.state.selectCircuit(circuit.id, l.id);
          this.syncDetails();
        });
        this.layoutBtnsEl.appendChild(b);
      }
    } else {
      this.layoutWrapEl.classList.add('hidden');
    }

    this._drawPreviewSilhouette(circuit.id, layout.id);
    this._syncCardBestBadges();
    this._renderRankings(layout.id);
  }

  _syncCardBestBadges() {
    for (const circuit of CIRCUITS) {
      const el = this.gridEl.querySelector(`[data-best-for="${circuit.id}"]`);
      if (!el) continue;
      let best = null;
      for (const l of circuit.layouts) {
        const b = this.state.getBestLapForLayout(l.id);
        if (b && (!best || b.timeSec < best.timeSec)) best = b;
      }
      el.textContent = best ? `★ ${formatLapTime(best.timeSec)}` : '';
    }
  }

  _renderRankings(layoutId) {
    if (!this.elOverallList || !this.elCategoryList) return;

    // 1. Overall Top 10
    const overall = this.state.getOverallRanking(layoutId);
    this.elOverallCount.textContent = `${overall.length} / 10`;
    this.elOverallList.innerHTML = this._buildRankingRowsHtml(overall, true);

    // 2. Per-Category Top 10 selector tabs
    const activeCatId = getCategoryById(this.selectedRankingCategoryId).id;
    this.elCategoryTabs.innerHTML = VEHICLE_CATEGORIES.map((cat) => {
      const count = this.state.getCategoryRanking(layoutId, cat.id).length;
      const isActive = cat.id === activeCatId;
      return `
        <button class="ranking-cat-btn ${isActive ? 'active' : ''}" data-rank-cat="${cat.id}">
          <span>${cat.name}</span>
          ${count > 0 ? `<span class="cat-rec-count">${count}</span>` : ''}
        </button>`;
    }).join('');

    this.elCategoryTabs.querySelectorAll('[data-rank-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedRankingCategoryId = btn.dataset.rankCat;
        this._renderRankings(layoutId);
      });
    });

    const catSpec = getCategoryById(activeCatId);
    const catList = this.state.getCategoryRanking(layoutId, activeCatId);
    this.elCategoryTitle.textContent = `車種別トップ10 · ${catSpec.name}`;
    this.elCategoryCount.textContent = `${catList.length} / 10`;
    this.elCategoryList.innerHTML = this._buildRankingRowsHtml(catList, false);
  }

  _buildRankingRowsHtml(entries, showCategory) {
    if (!entries || entries.length === 0) {
      return '<div class="ranking-empty">まだ記録がありません — コースを1周完走すると自動保存されます</div>';
    }
    return entries
      .map((entry, idx) => {
        const rank = idx + 1;
        const rankClass = rank <= 3 ? `rank-${rank}` : '';
        const cat = getCategoryById(entry.categoryId);
        const weather = getWeatherById(entry.weatherId);
        const specParts = showCategory
          ? [cat.name, entry.engineTypeId, entry.tireId, weather.icon]
          : [entry.engineTypeId, entry.drivetrain, entry.tireId, weather.icon];
        return `
          <div class="ranking-row ${rank === 1 ? 'rank-top1' : ''}">
            <span class="ranking-rank ${rankClass}">${rank}</span>
            <div class="ranking-main">
              <span class="ranking-time">${formatLapTime(entry.timeSec)}</span>
              <span class="ranking-spec">${specParts.join(' · ')}</span>
            </div>
            <span class="ranking-date">${formatRecordedDateTime(entry.recordedAt)}</span>
          </div>`;
      })
      .join('');
  }

  _drawPreviewSilhouette(circuitId, layoutId) {
    const ctx = this.previewCanvas.getContext('2d');
    const w = this.previewCanvas.width;
    const h = this.previewCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle telemetry grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let x = 20; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 20; y < h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const track = buildTrackSamples(layoutId);
    const pts = track.samples;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }

    const pad = 18;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const ox = (w - spanX * scale) * 0.5 + maxX * scale;
    const oz = (h - spanZ * scale) * 0.5 - minZ * scale;
    // Un-mirrored projection: Three.js +X is Left, -X is Right, +Z is Forward (Up)
    const toPx = (p) => [-p.x * scale + ox, h - (p.z * scale + oz)];

    // Pit lane preview (amber)
    const pitPts = track.pitLane.samples;
    if (pitPts.length > 2) {
      ctx.save();
      ctx.strokeStyle = '#ffaa2b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      pitPts.forEach((p, idx) => {
        const [px, py] = toPx(p);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Main course outline (layer 0 first, then overpass bridge layer 1 cleanly on top!)
    ctx.save();
    ctx.strokeStyle = '#38d6ff';
    ctx.lineWidth = 3.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(56, 214, 255, 0.45)';
    ctx.shadowBlur = 7;

    ctx.beginPath();
    pts.forEach((p, idx) => {
      const [px, py] = toPx(p);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();

    // Highlight Overpass Bridge segment (e.g. Suzuka crossover)
    const bridgePts = pts.filter((p) => p.isBridge);
    if (bridgePts.length > 2) {
      ctx.strokeStyle = '#070a11';
      ctx.lineWidth = 6.5;
      ctx.shadowBlur = 0;
      ctx.beginPath();
      bridgePts.forEach((p, idx) => {
        const [px, py] = toPx(p);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.strokeStyle = '#ff4a5c';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      bridgePts.forEach((p, idx) => {
        const [px, py] = toPx(p);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
    ctx.restore();

    // Start/Finish marker
    const [sx, sy] = toPx(pts[0]);
    ctx.fillStyle = '#e6192e';
    ctx.fillRect(sx - 4, sy - 4, 8, 8);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(sx - 4, sy - 4, 8, 8);
  }
}
