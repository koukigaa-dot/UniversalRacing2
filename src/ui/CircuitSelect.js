import { buildTrackSamples } from '../circuits/CircuitData.js';
import { CIRCUITS, WEATHER_PRESETS } from '../config/defaults.js';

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

    document.getElementById('btn-circuit-back').addEventListener('click', () => this.callbacks.onBack());
    document.getElementById('btn-circuit-garage').addEventListener('click', () => this.callbacks.onOpenGarage());
    document.getElementById('btn-circuit-launch').addEventListener('click', () => this.callbacks.onLaunch());

    this._renderCircuitList();
    this._renderWeatherButtons();
    this.syncDetails();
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
        <div class="circuit-card-meta">${circuit.feature}</div>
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
