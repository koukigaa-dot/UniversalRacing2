/**
 * Gran Turismo-inspired Driving HUD Controller
 * Renders sweeping GT tachometer arc, shift LEDs, digital speed/gear/PS,
 * vertical brake/throttle pedal gauges, 4-wheel tire temp/wear monitor, and G-meter.
 */
export class HudController {
  constructor() {
    this.root = document.getElementById('hud-driving');

    this.tachoCanvas = document.getElementById('gt-tacho-canvas');
    this.tachoCtx = this.tachoCanvas.getContext('2d');
    this.boostPanel = document.getElementById('hud-boost-panel');
    this.boostCanvas = document.getElementById('gt-boost-canvas');
    this.boostCtx = this.boostCanvas ? this.boostCanvas.getContext('2d') : null;
    this.gCanvas = document.getElementById('gt-gmeter-canvas');
    this.gCtx = this.gCanvas.getContext('2d');
    this.mapCanvas = document.getElementById('gt-minimap-canvas');
    this.mapCtx = this.mapCanvas.getContext('2d');
    this.elSurfaceTag = document.getElementById('hud-surface-tag');
    this.mapCache = null;

    this.elCircuitName = document.getElementById('hud-circuit-name');
    this.elWeatherBadge = document.getElementById('hud-weather-badge');
    this.elCarSummary = document.getElementById('hud-car-summary');
    this.elLapTime = document.getElementById('hud-lap-time');
    this.elLapNum = document.getElementById('hud-lap-num');
    this.elBestLap = document.getElementById('hud-best-lap');
    this.elCameraName = document.getElementById('hud-camera-name');

    this.elHintGarage = document.getElementById('hint-key-garage');
    this.elHintPause = document.getElementById('hint-key-pause');
    this.elHintCamera = document.getElementById('hint-key-camera');
    this.elHintTcs = document.getElementById('hint-key-tcs');
    this.elHintRespawn = document.getElementById('hint-key-respawn');

    this.elShiftLights = document.getElementById('hud-shift-lights');
    this.shiftLeds = Array.from(this.elShiftLights.querySelectorAll('.shift-led'));

    this.elPowerPS = document.getElementById('hud-power-ps');
    this.elRpmNum = document.getElementById('hud-rpm-num');
    this.elGearVal = document.getElementById('hud-gear-val');
    this.elShiftMode = document.getElementById('hud-shift-mode');
    this.elSpeedVal = document.getElementById('hud-speed-val');
    this.elBrakeBar = document.getElementById('hud-brake-bar');
    this.elThrottleBar = document.getElementById('hud-throttle-bar');
    this.elHbLamp = document.getElementById('hud-hb-lamp');
    this.elTcsLamp = document.getElementById('hud-tcs-lamp');
    this.elSteerDot = document.getElementById('hud-steer-dot');
    this.elDfReadout = document.getElementById('hud-df-readout');
    this.elGLat = document.getElementById('hud-g-lat');

    this.elFuelPanel = document.getElementById('hud-fuel-panel');
    this.elFuelPct = document.getElementById('hud-fuel-pct');
    this.elFuelBar = document.getElementById('hud-fuel-bar');
    this.elFuelLiters = document.getElementById('hud-fuel-liters');
    this.elFuelStatus = document.getElementById('hud-fuel-status');

    this.elCompound = document.getElementById('hud-tire-compound');
    this.elDriveBadge = document.getElementById('hud-drive-badge');
    this.tireEls = {
      FL: this._cacheTireEl('hud-tire-fl'),
      FR: this._cacheTireEl('hud-tire-fr'),
      RL: this._cacheTireEl('hud-tire-rl'),
      RR: this._cacheTireEl('hud-tire-rr'),
    };

    this._setupHiDpiCanvas(this.tachoCanvas, 512, 112);
    if (this.boostCanvas) this._setupHiDpiCanvas(this.boostCanvas, 124, 124);
    this._setupHiDpiCanvas(this.gCanvas, 110, 110);
    this._setupHiDpiCanvas(this.mapCanvas, 150, 120);
    this.flashTimer = 0;
    this._displayManifoldBar = 0;
  }

  setTrackMap(trackData) {
    const pts = trackData.samples;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const W = 150, H = 120, pad = 12;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanZ);
    const ox = (W - spanX * scale) * 0.5 + maxX * scale;
    const oz = (H - spanZ * scale) * 0.5 - minZ * scale;

    this.mapCache = {
      pts,
      pitPts: trackData.pitLane.samples,
      W,
      H,
      scale,
      ox,
      oz,
    };
  }

  _cacheTireEl(id) {
    const el = document.getElementById(id);
    return {
      temp: el.querySelector('.gt-tire-temp'),
      box: el.querySelector('.gt-tire-box'),
      fill: el.querySelector('.gt-tire-wear-fill'),
    };
  }

  _setupHiDpiCanvas(canvas, w, h) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
  }

  setVisible(visible) {
    this.root.classList.toggle('hidden', !visible);
  }

  updateSessionHeader(sessionConfig, machineSummary, cameraName) {
    const { circuit, layout, weather } = sessionConfig;
    const layoutSuffix = circuit.layouts.length > 1 ? ` · ${layout.name}` : '';
    this.elCircuitName.textContent = `${circuit.name}${layoutSuffix}`;
    this.elWeatherBadge.textContent = `${weather.icon} ${weather.name} · μ${weather.surfaceMu.toFixed(2)}`;
    this.elCarSummary.textContent = machineSummary;
    if (cameraName) this.elCameraName.textContent = cameraName;
  }

  updateKeyHints(bindings) {
    if (bindings.garage) this.elHintGarage.textContent = bindings.garage.label;
    if (bindings.pause) this.elHintPause.textContent = bindings.pause.label === 'BACKSPACE' ? 'BS' : bindings.pause.label;
    if (bindings.camera) this.elHintCamera.textContent = bindings.camera.label;
    if (bindings.tcs && this.elHintTcs) this.elHintTcs.textContent = bindings.tcs.label;
    if (bindings.respawn && this.elHintRespawn) this.elHintRespawn.textContent = bindings.respawn.label;
  }

  update(telemetry, dt) {
    this.flashTimer += dt;

    // Digital readouts
    this.elSpeedVal.textContent = String(Math.round(telemetry.speedKmh));
    this.elPowerPS.textContent = String(Math.round(telemetry.powerPS));
    this.elRpmNum.textContent = String(Math.round(telemetry.rpm));

    const txType = telemetry.transmissionType || 'SCT';
    const isCvt = txType === 'CVT';
    const gearText =
      telemetry.gear === -1
        ? 'R'
        : telemetry.gear === 0
          ? 'N'
          : isCvt
            ? 'D'
            : String(telemetry.gear);
    this.elGearVal.textContent = gearText;
    const nearRedline = telemetry.rpm >= telemetry.revLimit * 0.93;
    this.elGearVal.classList.toggle('redline', nearRedline);
    this.elShiftMode.textContent = isCvt ? 'CVT' : `${txType}·${telemetry.shiftMode}`;

    // Turbo Boost Pressure Gauge (shown only when Turbocharger is equipped)
    if (this.boostPanel && this.boostCtx) {
      const isTurbo = telemetry.aspiration === 'TB';
      this.boostPanel.classList.toggle('hidden', !isTurbo);
      if (isTurbo) {
        const targetBar = telemetry.manifoldBar ?? telemetry.boostBar ?? 0;
        this._displayManifoldBar += (targetBar - this._displayManifoldBar) * Math.min(1, dt * 18);
        this._drawBoostGauge(this._displayManifoldBar, telemetry.maxBoostBar || 1.5, telemetry.turboType || 'mid');
      }
    }

    // Pedals & steering
    this.elBrakeBar.style.height = `${Math.round(telemetry.brake * 100)}%`;
    this.elThrottleBar.style.height = `${Math.round(telemetry.throttle * 100)}%`;
    this.elHbLamp.classList.toggle('active', telemetry.handbrake > 0.2);

    // TCS indicator lamp (OFF / Armed / Actively Intervening flash)
    if (this.elTcsLamp) {
      const tcsLv = telemetry.tcsLevel ?? 0;
      this.elTcsLamp.textContent = tcsLv === 0 ? 'TCS OFF' : `TCS ${tcsLv}`;
      this.elTcsLamp.classList.toggle('armed', tcsLv > 0 && !telemetry.tcsActive);
      this.elTcsLamp.classList.toggle('intervening', Boolean(telemetry.tcsActive));
    }

    const steerPct = 50 + telemetry.steer * 46;
    this.elSteerDot.style.left = `${steerPct.toFixed(1)}%`;
    this.elDfReadout.textContent = `DF ${Math.round(telemetry.downforceKg)}kg`;

    // Fuel gauge indicator
    this._updateFuel(telemetry.fuelL, telemetry.fuelCapacityL, telemetry.fuelFraction);

    // Lap timer
    this.elLapTime.textContent = this._formatLapTime(telemetry.lapTime);
    this.elLapNum.textContent = String(telemetry.lapCount);
    this.elBestLap.textContent = telemetry.bestLap ? this._formatLapTime(telemetry.bestLap) : '--:--.---';

    // Shift Lights (GT7 progressive LEDs + flash at redline)
    const revStart = telemetry.revLimit * 0.72;
    const revProgress = Math.max(0, Math.min(1, (telemetry.rpm - revStart) / (telemetry.revLimit - revStart)));
    const activeLeds = Math.round(revProgress * this.shiftLeds.length);
    const shouldFlash = telemetry.rpm >= telemetry.revLimit * 0.96 && Math.floor(this.flashTimer * 14) % 2 === 0;
    this.elShiftLights.classList.toggle('shift-flash', shouldFlash);

    this.shiftLeds.forEach((led, idx) => {
      led.classList.remove('on-cyan', 'on-amber', 'on-red');
      if (!shouldFlash && idx < activeLeds) {
        if (idx < 4) led.classList.add('on-cyan');
        else if (idx < 7) led.classList.add('on-amber');
        else led.classList.add('on-red');
      }
    });

    // 4-Wheel Tire HUD
    this.elCompound.textContent = telemetry.tireSpec.code;
    this.elDriveBadge.textContent = telemetry.drivetrain;
    this._updateTires(telemetry.tires, telemetry.tireSpec);

    // Draw Gran Turismo Tachometer, G-Meter & Live Mini-Map canvases
    this._drawTachometer(telemetry.rpm, telemetry.revLimit, telemetry.maxRpmScale);
    this._drawGMeter(telemetry.latG, telemetry.lonG);
    this._drawMiniMap(telemetry.worldPos, telemetry.surfaceSample);
    this.elGLat.textContent = `${Math.hypot(telemetry.latG, telemetry.lonG).toFixed(2)} G`;
  }

  _drawMiniMap(worldPos, surfaceSample) {
    if (this.elSurfaceTag && surfaceSample) {
      this.elSurfaceTag.className = 'gt-surface-tag';
      if (surfaceSample.inPitBox) {
        this.elSurfaceTag.textContent = 'PIT BOX';
        this.elSurfaceTag.classList.add('pit');
      } else if (surfaceSample.inPitLane) {
        this.elSurfaceTag.textContent = 'PIT LANE';
        this.elSurfaceTag.classList.add('pit');
      } else if (surfaceSample.isBridge) {
        this.elSurfaceTag.textContent = 'OVERPASS';
        this.elSurfaceTag.classList.add('bridge');
      } else if (surfaceSample.surfaceType === 'grass') {
        this.elSurfaceTag.textContent = 'OFF TRACK';
        this.elSurfaceTag.classList.add('offtrack');
      } else if (surfaceSample.surfaceType === 'curb') {
        this.elSurfaceTag.textContent = 'CURB';
      } else {
        this.elSurfaceTag.textContent = 'ASPHALT';
      }
    }

    if (!this.mapCache) return;
    const { pts, pitPts, W, H, scale, ox, oz } = this.mapCache;
    const ctx = this.mapCtx;
    ctx.clearRect(0, 0, W, H);

    // Un-mirrored projection: Three.js +X is Left, -X is Right, +Z is Forward (Up)
    const toPx = (x, z) => [-x * scale + ox, H - (z * scale + oz)];

    // Pit lane
    if (pitPts.length > 2) {
      ctx.strokeStyle = 'rgba(255, 170, 43, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      pitPts.forEach((p, idx) => {
        const [px, py] = toPx(p.x, p.z);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Track loop (decimated slightly for fast 60fps 2D canvas draw)
    const step = Math.max(1, Math.floor(pts.length / 260));
    ctx.strokeStyle = 'rgba(224, 236, 250, 0.78)';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += step) {
      const [px, py] = toPx(pts[i].x, pts[i].z);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    // Start/Finish tick
    const [sx, sy] = toPx(pts[0].x, pts[0].z);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - 2.5, sy - 2.5, 5, 5);

    // Live player marker
    if (worldPos) {
      const [cx, cy] = toPx(worldPos.x, worldPos.z);
      ctx.fillStyle = '#ff253b';
      ctx.shadowColor = 'rgba(255, 37, 59, 0.9)';
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _updateFuel(fuelL, fuelCapacityL, fuelFraction) {
    if (!this.elFuelPanel) return;
    const frac = Math.max(0, Math.min(1, fuelFraction ?? 1));
    const pct = Math.round(frac * 100);
    const liters = Math.max(0, fuelL ?? 0);

    this.elFuelPct.textContent = `${pct}%`;
    this.elFuelBar.style.width = `${(frac * 100).toFixed(1)}%`;
    this.elFuelLiters.textContent = `${liters.toFixed(1)} / ${Math.round(fuelCapacityL || 0)} L`;

    const isCritical = frac <= 0.1;
    const isLow = !isCritical && frac <= 0.25;
    this.elFuelPanel.classList.toggle('critical', isCritical);
    this.elFuelPanel.classList.toggle('low', isLow);

    if (liters <= 0.05) {
      this.elFuelStatus.textContent = 'EMPTY';
    } else if (isCritical) {
      this.elFuelStatus.textContent = 'PIT NOW';
    } else if (isLow) {
      this.elFuelStatus.textContent = 'LOW';
    } else {
      this.elFuelStatus.textContent = 'E — F';
    }
  }

  _updateTires(tires, spec) {
    for (const pos of ['FL', 'FR', 'RL', 'RR']) {
      const data = tires[pos];
      const ui = this.tireEls[pos];
      ui.temp.textContent = `${Math.round(data.temp)}°`;
      ui.fill.style.height = `${Math.max(4, Math.round(data.wear * 100))}%`;

      let color = '#e8f4ff';
      let glow = 'rgba(232, 244, 255, 0.25)';
      if (data.temp < spec.optTempMin - 10) {
        color = '#38a6ff'; // Cold blue
        glow = 'rgba(56, 166, 255, 0.45)';
      } else if (data.temp < spec.optTempMin) {
        color = '#7ce0ff'; // Warming up
        glow = 'rgba(124, 224, 255, 0.35)';
      } else if (data.temp <= spec.optTempMax) {
        color = '#32e685'; // Optimal green
        glow = 'rgba(50, 230, 133, 0.45)';
      } else if (data.temp <= spec.optTempMax + 16) {
        color = '#ffaa2b'; // Getting hot
        glow = 'rgba(255, 170, 43, 0.5)';
      } else {
        color = '#ff2a3f'; // Overheating
        glow = 'rgba(255, 42, 63, 0.65)';
      }

      ui.box.style.borderColor = color;
      ui.box.style.boxShadow = `0 0 10px ${glow}`;
      ui.fill.style.background =
        data.wear < 0.25
          ? 'linear-gradient(180deg, #ff4757, #9c1120)'
          : `linear-gradient(180deg, ${color}, rgba(255,255,255,0.65))`;
    }
  }

  _drawTachometer(rpm, revLimit, maxScale) {
    const ctx = this.tachoCtx;
    const W = 512;
    const H = 112;
    ctx.clearRect(0, 0, W, H);

    // Sweeping GT-style arched rev bar: rises gently from bottom-left then sweeps across top
    const totalSegments = 64;
    const rpmClamped = Math.max(0, Math.min(maxScale, rpm));
    const activeRatio = rpmClamped / maxScale;
    const redlineRatio = (revLimit * 0.9) / maxScale;
    const limitRatio = revLimit / maxScale;

    const getPoint = (t) => {
      // Smooth curved arc across the top of the instrument cluster
      const x = 18 + t * (W - 36);
      const arch = Math.sin(t * Math.PI);
      const y = 76 - arch * 54;
      const dx = W - 36;
      const dy = -Math.cos(t * Math.PI) * Math.PI * 54;
      const angle = Math.atan2(dy, dx);
      return { x, y, angle };
    };

    // Draw segmented rev bar (iconic GT Sport / GT7 crisp blocks)
    for (let i = 0; i < totalSegments; i++) {
      const t = i / (totalSegments - 1);
      const pt = getPoint(t);
      const isLit = t <= activeRatio;
      const isRedZone = t >= redlineRatio;

      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.angle);

      const segW = 5.2;
      const segH = isRedZone ? 17 : 14;

      if (isLit) {
        if (t >= redlineRatio) {
          ctx.fillStyle = '#ff253b';
          ctx.shadowColor = 'rgba(255, 37, 59, 0.85)';
          ctx.shadowBlur = 10;
        } else if (t >= redlineRatio - 0.14) {
          ctx.fillStyle = '#ffbc38';
          ctx.shadowColor = 'rgba(255, 188, 56, 0.55)';
          ctx.shadowBlur = 6;
        } else {
          ctx.fillStyle = '#f2f8ff';
          ctx.shadowColor = 'rgba(56, 214, 255, 0.45)';
          ctx.shadowBlur = 6;
        }
      } else {
        ctx.fillStyle = isRedZone ? 'rgba(230, 25, 46, 0.24)' : 'rgba(255, 255, 255, 0.12)';
      }

      ctx.fillRect(-segW / 2, -segH / 2, segW, segH);
      ctx.restore();
    }

    // RPM scale numbers along the arc
    const maxK = Math.round(maxScale / 1000);
    const stepK = maxK > 14 ? 2 : 1;
    ctx.font = '700 11px Rajdhani, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let k = 0; k <= maxK; k += stepK) {
      const t = (k * 1000) / maxScale;
      if (t > 1) break;
      const pt = getPoint(t);
      const nx = -Math.sin(pt.angle);
      const ny = Math.cos(pt.angle);
      const labelX = pt.x + nx * 19;
      const labelY = pt.y + ny * 19;

      ctx.fillStyle = t >= redlineRatio ? '#ff4a5c' : 'rgba(220, 232, 248, 0.72)';
      ctx.fillText(String(k), labelX, labelY);
    }

    // Redline marker notch
    if (limitRatio <= 1) {
      const lp = getPoint(limitRatio);
      ctx.save();
      ctx.translate(lp.x, lp.y);
      ctx.rotate(lp.angle);
      ctx.fillStyle = '#ff253b';
      ctx.fillRect(-1.5, -13, 3, 26);
      ctx.restore();
    }
  }

  _drawGMeter(latG, lonG) {
    const ctx = this.gCtx;
    const S = 110;
    const cx = S / 2;
    const cy = S / 2;
    const maxR = 44;

    ctx.clearRect(0, 0, S, S);

    // Concentric rings (0.5G, 1.0G, 1.5G)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    for (const frac of [0.33, 0.66, 1.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crosshair
    ctx.beginPath();
    ctx.moveTo(cx - maxR, cy);
    ctx.lineTo(cx + maxR, cy);
    ctx.moveTo(cx, cy - maxR);
    ctx.lineTo(cx, cy + maxR);
    ctx.stroke();

    // Live G dot (clamped to 1.8G display radius): braking (lonG < 0) moves UP, right turn (latG < 0) moves LEFT
    const maxG = 1.8;
    const gx = Math.max(-1, Math.min(1, latG / maxG));
    const gy = Math.max(-1, Math.min(1, lonG / maxG));
    const px = cx + gx * maxR;
    const py = cy + gy * maxR;

    // Subtle vector line
    ctx.strokeStyle = 'rgba(230, 25, 46, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(px, py);
    ctx.stroke();

    // Glowing dot
    ctx.fillStyle = '#ff3047';
    ctx.shadowColor = 'rgba(255, 48, 71, 0.9)';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px, py, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawBoostGauge(manifoldBar, maxBoostBar, turboType) {
    const ctx = this.boostCtx;
    const S = 124;
    const cx = S / 2;
    const cy = S / 2;
    const R = 50;

    ctx.clearRect(0, 0, S, S);

    // Dial sweep from 135° (bottom-left) clockwise to 405° (bottom-right), total 270°
    const startAng = Math.PI * 0.75;
    const totalSweep = Math.PI * 1.5;
    const minBar = -0.6;
    const dialMaxBar = Math.max(1.0, Math.ceil((maxBoostBar + 0.15) * 2) / 2); // clean 0.5 bar dial ceiling
    const barToAngle = (b) => {
      const t = Math.max(0, Math.min(1, (b - minBar) / (dialMaxBar - minBar)));
      return startAng + t * totalSweep;
    };

    const zeroAng = barToAngle(0);
    const setMaxAng = barToAngle(maxBoostBar);
    const curAng = barToAngle(manifoldBar);

    // Outer background track arc
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.beginPath();
    ctx.arc(cx, cy, R, startAng, startAng + totalSweep);
    ctx.stroke();

    // Red high-boost warning zone arc near peak set boost
    const redZoneStart = barToAngle(maxBoostBar * 0.80);
    ctx.strokeStyle = 'rgba(255, 37, 59, 0.42)';
    ctx.beginPath();
    ctx.arc(cx, cy, R, redZoneStart, setMaxAng);
    ctx.stroke();

    // Active glowing boost/vacuum arc from 0.0 bar to current manifold pressure
    ctx.lineWidth = 7;
    if (manifoldBar >= 0) {
      const ratio = maxBoostBar > 0 ? manifoldBar / maxBoostBar : 0;
      ctx.strokeStyle = ratio > 0.85 ? '#ff3047' : ratio > 0.50 ? '#ffaa2b' : '#38d6ff';
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(cx, cy, R, zeroAng, curAng);
      ctx.stroke();
      ctx.shadowBlur = 0;
    } else {
      ctx.strokeStyle = 'rgba(110, 165, 235, 0.65)';
      ctx.beginPath();
      ctx.arc(cx, cy, R, curAng, zeroAng);
      ctx.stroke();
    }

    // Tick marks (0, 0.5, 1.0, ... up to dialMaxBar)
    ctx.lineCap = 'butt';
    ctx.font = '700 8.5px Rajdhani, Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tickStep = dialMaxBar > 2.2 ? 1.0 : 0.5;
    for (let b = 0; b <= dialMaxBar + 0.001; b += tickStep) {
      const a = barToAngle(b);
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      ctx.strokeStyle = b >= maxBoostBar * 0.8 ? '#ff5566' : 'rgba(230, 240, 255, 0.75)';
      ctx.lineWidth = b === 0 ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + cosA * (R - 7), cy + sinA * (R - 7));
      ctx.lineTo(cx + cosA * (R + 2), cy + sinA * (R + 2));
      ctx.stroke();

      const lx = cx + cosA * (R - 15);
      const ly = cy + sinA * (R - 15);
      ctx.fillStyle = b >= maxBoostBar * 0.8 ? '#ff6a78' : 'rgba(210, 226, 248, 0.78)';
      ctx.fillText(b % 1 === 0 ? String(b) : b.toFixed(1), lx, ly);
    }

    // Sweeping needle
    const cosN = Math.cos(curAng);
    const sinN = Math.sin(curAng);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(255, 48, 71, 0.75)';
    ctx.shadowBlur = 5;
    ctx.beginPath();
    ctx.moveTo(cx - cosN * 8, cy - sinN * 8);
    ctx.lineTo(cx + cosN * (R - 4), cy + sinN * (R - 4));
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Center hub cap
    ctx.fillStyle = '#e6192e';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Header tag & live digital boost readout
    ctx.fillStyle = 'rgba(180, 200, 228, 0.78)';
    ctx.font = '700 8.5px Rajdhani, Inter, sans-serif';
    ctx.fillText('BOOST', cx, cy - 16);

    const sign = manifoldBar > 0.005 ? '+' : '';
    ctx.fillStyle = manifoldBar >= maxBoostBar * 0.85 ? '#ff5868' : manifoldBar > 0.05 ? '#ffffff' : '#94b8e6';
    ctx.font = '700 15px Rajdhani, Inter, sans-serif';
    ctx.fillText(`${sign}${manifoldBar.toFixed(2)}`, cx, cy + 20);

    const tbLabel = turboType === 'low' ? 'BAR · LOW' : turboType === 'high' ? 'BAR · HIGH' : 'BAR · MID';
    ctx.fillStyle = 'rgba(170, 194, 224, 0.68)';
    ctx.font = '700 8px Rajdhani, Inter, sans-serif';
    ctx.fillText(tbLabel, cx, cy + 33);
  }

  _formatLapTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }
}
