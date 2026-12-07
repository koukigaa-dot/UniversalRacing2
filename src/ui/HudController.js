/**
 * Transparent Motorsport Cockpit Driving HUD Controller
 * - Top Left: Circuit weather & temperature conditions (no circuit name)
 * - Top Center: Live current lap time
 * - Top Right: Full circuit overview map
 * - Mid Right: Session lap times ("Lap | Time", translucent gray; purple for session fastest)
 * - Bottom Center: Compact Tires + Analog Speedometer (w/ Fuel) + Digital/Shift/MFD (Q/W) + Analog Tachometer (w/ Boost)
 */

const MFD_PAGES = [
  { id: 'gmeter', title: 'G-METER' },
  { id: 'zoom_map', title: 'ZOOM MAP' },
];

export class HudController {
  constructor() {
    this.root = document.getElementById('hud-driving');

    // Top bar elements
    this.elWeatherBadge = document.getElementById('hud-weather-badge');
    this.elAirTemp = document.getElementById('hud-air-temp');
    this.elTrackTemp = document.getElementById('hud-track-temp');
    this.elTrackMu = document.getElementById('hud-track-mu');
    this.elLapTime = document.getElementById('hud-lap-time');
    this.mapCanvas = document.getElementById('gt-minimap-canvas');
    this.mapCtx = this.mapCanvas.getContext('2d');
    this.elSurfaceTag = document.getElementById('hud-surface-tag');

    // Mid-right session lap list
    this.elLapList = document.getElementById('hud-lap-list');
    this._renderedLapSignature = '';

    // Bottom-center gauges & digital readouts
    this.speedCanvas = document.getElementById('gt-speed-canvas');
    this.speedCtx = this.speedCanvas.getContext('2d');
    this.tachoCanvas = document.getElementById('gt-tacho-canvas');
    this.tachoCtx = this.tachoCanvas.getContext('2d');
    this.mfdCanvas = document.getElementById('gt-mfd-canvas');
    this.mfdCtx = this.mfdCanvas.getContext('2d');

    this.elShiftLights = document.getElementById('hud-shift-lights');
    this.elMachBadge = document.getElementById('hud-mach-badge');
    this.shiftLeds = Array.from(this.elShiftLights.querySelectorAll('.shift-led'));
    this.elSpeedVal = document.getElementById('hud-speed-val');
    this.elGearVal = document.getElementById('hud-gear-val');
    this.elShiftMode = document.getElementById('hud-shift-mode');
    this.elHbLamp = document.getElementById('hud-hb-lamp');
    this.elTcsLamp = document.getElementById('hud-tcs-lamp');

    // MFD header/footer
    this.elMfdPrevKey = document.getElementById('hud-mfd-prev-key');
    this.elMfdNextKey = document.getElementById('hud-mfd-next-key');
    this.elMfdTitle = document.getElementById('hud-mfd-title');
    this.elMfdSub = document.getElementById('hud-mfd-sub');
    this.elMfdDots = document.getElementById('hud-mfd-dots');
    this.mfdIndex = 0;

    // Compact tires
    this.elCompound = document.getElementById('hud-tire-compound');
    this.elDriveBadge = document.getElementById('hud-drive-badge');
    this.tireEls = {
      FL: this._cacheTireEl('hud-tire-fl'),
      FR: this._cacheTireEl('hud-tire-fr'),
      RL: this._cacheTireEl('hud-tire-rl'),
      RR: this._cacheTireEl('hud-tire-rr'),
    };

    this._setupHiDpiCanvas(this.speedCanvas, 188, 188);
    this._setupHiDpiCanvas(this.tachoCanvas, 188, 188);
    this._setupHiDpiCanvas(this.mfdCanvas, 144, 128);
    this._setupHiDpiCanvas(this.mapCanvas, 168, 132);

    this.mapCache = null;
    this.flashTimer = 0;
    this._displayManifoldBar = 0;

    this._renderMfdHeader();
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

  setTrackMap(trackData) {
    const pts = trackData.samples;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const W = 168, H = 132, pad = 12;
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

  resetSessionLaps() {
    this._renderedLapSignature = '';
    if (this.elLapList) this.elLapList.innerHTML = '';
  }

  cycleMfd(delta = 1) {
    const len = MFD_PAGES.length;
    this.mfdIndex = ((this.mfdIndex + delta) % len + len) % len;
    this._renderMfdHeader();
    return MFD_PAGES[this.mfdIndex];
  }

  _renderMfdHeader() {
    const page = MFD_PAGES[this.mfdIndex];
    if (this.elMfdTitle) this.elMfdTitle.textContent = page.title;
    if (this.elMfdDots) {
      this.elMfdDots.innerHTML = MFD_PAGES.map(
        (_, i) => `<span class="gt-mfd-dot${i === this.mfdIndex ? ' active' : ''}"></span>`
      ).join('');
    }
  }

  updateSessionHeader(sessionConfig) {
    const weather = sessionConfig?.weather;
    if (!weather) return;
    if (this.elWeatherBadge) {
      this.elWeatherBadge.textContent = `${weather.icon} ${weather.name}`;
    }
    if (this.elAirTemp) {
      const airC = weather.airTempC ?? 22;
      this.elAirTemp.textContent = `AIR ${airC}°C`;
    }
    if (this.elTrackTemp) {
      const trkC = weather.trackTempC ?? 30;
      this.elTrackTemp.textContent = `TRK ${trkC}°C`;
    }
    if (this.elTrackMu) {
      this.elTrackMu.textContent = `μ ${weather.surfaceMu.toFixed(2)}`;
    }
  }

  updateKeyHints(bindings) {
    if (bindings.mfdPrev && this.elMfdPrevKey) this.elMfdPrevKey.textContent = bindings.mfdPrev.label;
    if (bindings.mfdNext && this.elMfdNextKey) this.elMfdNextKey.textContent = bindings.mfdNext.label;
  }

  update(telemetry, dt) {
    this.flashTimer += dt;

    // Top Center: Current lap time
    if (this.elLapTime) {
      this.elLapTime.textContent = this._formatLapTime(telemetry.lapTime || 0);
    }

    // Mid Right: Session lap times
    this._updateLapList(telemetry.sessionLaps, telemetry.sessionFastestLap);

    // Center Top: Digital speed, gear, shift mode & shift LEDs
    const speedKmh = telemetry.speedKmh || 0;
    this.elSpeedVal.textContent = String(Math.round(speedKmh));

    if (this.elMachBadge) {
      const mach = telemetry.mach || 0;
      const showMach = mach >= 0.80;
      this.elMachBadge.classList.toggle('hidden', !showMach);
      if (showMach) {
        this.elMachBadge.textContent = mach >= 1.0 ? `⚡ MACH ${mach.toFixed(2)}` : `MACH ${mach.toFixed(2)}`;
        this.elMachBadge.classList.toggle('supersonic', mach >= 1.0);
      }
    }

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
    this.elShiftMode.textContent = isCvt ? 'CVT' : telemetry.shiftMode;

    // Shift Indicator LEDs
    const revStart = telemetry.revLimit * 0.72;
    const revProgress = Math.max(0, Math.min(1, (telemetry.rpm - revStart) / Math.max(1, telemetry.revLimit - revStart)));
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

    // Assist lamps
    this.elHbLamp.classList.toggle('active', telemetry.handbrake > 0.2);
    if (this.elTcsLamp) {
      const tcsLv = telemetry.tcsLevel ?? 0;
      this.elTcsLamp.textContent = tcsLv === 0 ? 'TCS OFF' : `TCS ${tcsLv}`;
      this.elTcsLamp.classList.toggle('armed', tcsLv > 0 && !telemetry.tcsActive);
      this.elTcsLamp.classList.toggle('intervening', Boolean(telemetry.tcsActive));
    }

    // Smooth manifold/boost reading for built-in boost gauge inside Tachometer
    const targetBar =
      telemetry.aspiration === 'TB'
        ? (telemetry.manifoldBar ?? telemetry.boostBar ?? 0)
        : telemetry.aspiration === 'SC'
          ? (telemetry.boostBar ?? 0)
          : 0;
    this._displayManifoldBar += (targetBar - this._displayManifoldBar) * Math.min(1, dt * 18);

    // Compact 4-Wheel Tire Condition
    this.elCompound.textContent = telemetry.tireSpec.code;
    this.elDriveBadge.textContent = telemetry.drivetrain;
    this._updateTires(telemetry.tires, telemetry.tireSpec);

    // Draw Speedometer (w/ Fuel), Tachometer (w/ Boost), Full Map & Active MFD Page
    this._drawSpeedometer(speedKmh, telemetry.fuelFraction ?? 1, telemetry.fuelL ?? 0, telemetry.theoreticalTopKmh);
    this._drawTachometer(
      telemetry.rpm,
      telemetry.revLimit,
      telemetry.maxRpmScale,
      this._displayManifoldBar,
      telemetry.maxBoostBar || 1.5,
      telemetry.aspiration || 'NA'
    );
    this._drawMiniMap(telemetry.worldPos, telemetry.surfaceSample);
    this._drawActiveMfd(telemetry);
  }

  _updateLapList(sessionLaps, sessionFastestLap) {
    if (!this.elLapList) return;
    const laps = Array.isArray(sessionLaps) ? sessionLaps : [];
    const fastestLapNum = sessionFastestLap ? sessionFastestLap.lap : -1;
    const sig = `${laps.length}:${fastestLapNum}`;
    if (sig === this._renderedLapSignature) return;
    this._renderedLapSignature = sig;

    if (laps.length === 0) {
      this.elLapList.innerHTML = '';
      return;
    }

    // Show up to the latest 8 completed laps (ensure session fastest is always visible if older)
    const maxVisible = 8;
    const recent = laps.slice(-maxVisible);
    if (sessionFastestLap && !recent.some((l) => l.lap === fastestLapNum)) {
      recent[0] = sessionFastestLap;
    }

    this.elLapList.innerHTML = recent
      .map((entry) => {
        const isFastest = entry.lap === fastestLapNum;
        return `<div class="gt-lap-row${isFastest ? ' fastest' : ''}">` +
          `<span class="gt-lap-num">${entry.lap}</span>` +
          `<span class="gt-lap-sep">|</span>` +
          `<span class="gt-lap-time">${this._formatLapTime(entry.time)}</span>` +
          `</div>`;
      })
      .join('');
  }

  _updateTires(tires, spec) {
    for (const pos of ['FL', 'FR', 'RL', 'RR']) {
      const data = tires[pos];
      const ui = this.tireEls[pos];
      ui.temp.textContent = `${Math.round(data.temp)}°`;
      ui.fill.style.height = `${Math.max(4, Math.round(data.wear * 100))}%`;

      let color = '#e8f4ff';
      if (data.temp < spec.optTempMin - 10) {
        color = '#38a6ff';
      } else if (data.temp < spec.optTempMin) {
        color = '#7ce0ff';
      } else if (data.temp <= spec.optTempMax) {
        color = '#32e685';
      } else if (data.temp <= spec.optTempMax + 16) {
        color = '#ffaa2b';
      } else {
        color = '#ff2a3f';
      }

      ui.box.style.borderColor = color;
      ui.fill.style.background =
        data.wear < 0.25
          ? 'linear-gradient(180deg, #ff4757, #9c1120)'
          : `linear-gradient(180deg, ${color}, rgba(255,255,255,0.68))`;
    }
  }

  _computeSpeedDialScale(theoreticalTopKmh) {
    const target = Math.max(120, (theoreticalTopKmh || 280) * 1.04);
    const presets = [140, 160, 180, 200, 240, 280, 320, 360, 400, 450, 500];
    for (const p of presets) {
      if (target <= p) {
        const majorStep = p <= 200 ? 20 : p <= 360 ? 40 : 50;
        return { maxSpeed: p, majorStep };
      }
    }
    const maxSpeed = Math.ceil(target / 100) * 100;
    return { maxSpeed, majorStep: maxSpeed > 800 ? 200 : 100 };
  }

  /**
   * Circular Needle-less Speedometer (transparent background) with circular Fuel Gauge inside.
   */
  _drawSpeedometer(speedKmh, fuelFraction, fuelL, theoreticalTopKmh) {
    const ctx = this.speedCtx;
    const S = 188;
    const cx = S / 2;
    const cy = S / 2;
    const R = 78;

    ctx.clearRect(0, 0, S, S);

    // Automatically determine dial scale from the vehicle's gear ratio setup
    const { maxSpeed, majorStep } = this._computeSpeedDialScale(theoreticalTopKmh);

    const startAng = Math.PI * 0.75; // 135°
    const totalSweep = Math.PI * 1.5; // 270°
    const speedClamped = Math.max(0, Math.min(maxSpeed, speedKmh));
    const curAng = startAng + (speedClamped / maxSpeed) * totalSweep;

    // Outer track ring
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.beginPath();
    ctx.arc(cx, cy, R, startAng, startAng + totalSweep);
    ctx.stroke();

    // Active speed arc (needle-less glowing sweep)
    if (speedClamped > 0.5) {
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#38d6ff';
      ctx.shadowColor = 'rgba(56, 214, 255, 0.85)';
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.arc(cx, cy, R, startAng, curAng);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Scale ticks & labels
    const minorStep = majorStep / 2;
    ctx.lineCap = 'butt';
    ctx.font = '700 10.5px Rajdhani, Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let v = 0; v <= maxSpeed; v += minorStep) {
      const t = v / maxSpeed;
      const a = startAng + t * totalSweep;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const isMajor = v % majorStep === 0;

      ctx.strokeStyle = isMajor ? 'rgba(255, 255, 255, 0.92)' : 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = isMajor ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + cosA * (R - (isMajor ? 11 : 7)), cy + sinA * (R - (isMajor ? 11 : 7)));
      ctx.lineTo(cx + cosA * (R - 2), cy + sinA * (R - 2));
      ctx.stroke();

      if (isMajor) {
        const lx = cx + cosA * (R - 22);
        const ly = cy + sinA * (R - 22);
        ctx.fillStyle = 'rgba(240, 248, 255, 0.92)';
        ctx.fillText(String(v), lx, ly);
      }
    }

    // Built-in Circular Fuel Gauge in center of Speedometer
    const frac = Math.max(0, Math.min(1, fuelFraction));
    const isCritical = frac <= 0.1;
    const isLow = !isCritical && frac <= 0.25;
    const blinkOff = isCritical && Math.floor(this.flashTimer * 6) % 2 === 0;

    const fR = 36;
    const fStart = Math.PI * 0.78;
    const fSweep = Math.PI * 1.44;
    const fCur = fStart + frac * fSweep;

    // Circular fuel track
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = isCritical ? 'rgba(255, 56, 76, 0.35)' : 'rgba(255, 255, 255, 0.2)';
    ctx.beginPath();
    ctx.arc(cx, cy, fR, fStart, fStart + fSweep);
    ctx.stroke();

    // Active circular fuel arc
    if (!blinkOff && frac > 0.005) {
      const fColor = isCritical ? '#ff384c' : isLow ? '#ffaa2b' : '#38d6ff';
      ctx.strokeStyle = fColor;
      ctx.shadowColor = fColor;
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.arc(cx, cy, fR, fStart, fCur);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // E / F markers at arc ends
    ctx.font = '700 8.5px Rajdhani, Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const eAng = fStart - 0.14;
    const fAng = fStart + fSweep + 0.14;
    ctx.fillStyle = isCritical ? '#ff5868' : 'rgba(220, 236, 255, 0.85)';
    ctx.fillText('E', cx + Math.cos(eAng) * (fR + 2), cy + Math.sin(eAng) * (fR + 2) + 8);
    ctx.fillStyle = 'rgba(220, 236, 255, 0.85)';
    ctx.fillText('F', cx + Math.cos(fAng) * (fR + 2), cy + Math.sin(fAng) * (fR + 2) + 8);

    // Center fuel readout
    ctx.fillStyle = isCritical ? '#ff5868' : isLow ? '#ffbc38' : 'rgba(210, 228, 248, 0.85)';
    ctx.font = '700 8.5px Rajdhani, Inter, sans-serif';
    ctx.fillText('FUEL', cx, cy - 13);

    ctx.fillStyle = isCritical ? '#ff4a5c' : isLow ? '#ffcf4d' : '#ffffff';
    ctx.font = '700 16px Rajdhani, Inter, sans-serif';
    ctx.fillText(`${Math.round(frac * 100)}%`, cx, cy + 2);

    ctx.fillStyle = 'rgba(205, 224, 245, 0.82)';
    ctx.font = '700 9px Rajdhani, Inter, sans-serif';
    ctx.fillText(`${Math.max(0, fuelL).toFixed(1)} L`, cx, cy + 16);

    // Outer dial label at bottom opening
    ctx.fillStyle = 'rgba(215, 232, 252, 0.82)';
    ctx.font = '700 9.5px Rajdhani, Inter, sans-serif';
    ctx.fillText('KM/H', cx, cy + 62);
  }

  /**
   * Circular Needle-less Tachometer (transparent background) with circular Boost Gauge inside.
   */
  _drawTachometer(rpm, revLimit, maxScale, manifoldBar, maxBoostBar, aspiration) {
    const ctx = this.tachoCtx;
    const S = 188;
    const cx = S / 2;
    const cy = S / 2;
    const R = 78;

    ctx.clearRect(0, 0, S, S);

    const startAng = Math.PI * 0.75; // 135°
    const totalSweep = Math.PI * 1.5; // 270°
    const rpmClamped = Math.max(0, Math.min(maxScale, rpm));
    const curAng = startAng + (rpmClamped / maxScale) * totalSweep;
    const redStartAng = startAng + ((revLimit * 0.9) / maxScale) * totalSweep;
    const limitAng = startAng + Math.min(1, revLimit / maxScale) * totalSweep;

    // Base ring
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.beginPath();
    ctx.arc(cx, cy, R, startAng, startAng + totalSweep);
    ctx.stroke();

    // Redline zone arc
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(255, 37, 59, 0.52)';
    ctx.beginPath();
    ctx.arc(cx, cy, R, redStartAng, startAng + totalSweep);
    ctx.stroke();

    // Active RPM progress arc (needle-less glowing sweep)
    if (rpmClamped > maxScale * 0.005) {
      const inRed = rpmClamped >= revLimit * 0.9;
      ctx.lineWidth = 7;
      ctx.strokeStyle = inRed ? '#ff253b' : '#ffffff';
      ctx.shadowColor = inRed ? 'rgba(255, 37, 59, 0.9)' : 'rgba(255, 255, 255, 0.65)';
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.arc(cx, cy, R, startAng, curAng);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // RPM ticks & numbers (direct RPM for ultra-low-RPM engines <= 500, x1000 otherwise)
    const isLowRpmScale = maxScale <= 500;
    ctx.lineCap = 'butt';
    ctx.font = '700 10.5px Rajdhani, Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (isLowRpmScale) {
      const majorStep = maxScale <= 120 ? 20 : maxScale <= 240 ? 20 : 50;
      const minorStep = majorStep / 2;
      for (let v = 0; v <= maxScale + 0.01; v += minorStep) {
        const t = v / maxScale;
        if (t > 1.001) break;
        const a = startAng + t * totalSweep;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        const isMajor = Math.abs(v % majorStep) < 0.01 || Math.abs((v % majorStep) - majorStep) < 0.01;
        const isRed = v >= revLimit * 0.9;

        ctx.strokeStyle = isRed
          ? '#ff4558'
          : isMajor
            ? 'rgba(255, 255, 255, 0.92)'
            : 'rgba(255, 255, 255, 0.38)';
        ctx.lineWidth = isMajor ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(cx + cosA * (R - (isMajor ? 11 : 7)), cy + sinA * (R - (isMajor ? 11 : 7)));
        ctx.lineTo(cx + cosA * (R - 2), cy + sinA * (R - 2));
        ctx.stroke();

        if (isMajor) {
          const lx = cx + cosA * (R - 22);
          const ly = cy + sinA * (R - 22);
          ctx.fillStyle = isRed ? '#ff5868' : 'rgba(240, 248, 255, 0.92)';
          ctx.fillText(String(Math.round(v)), lx, ly);
        }
      }
    } else {
      const maxK = Math.round(maxScale / 1000);
      const stepK = maxK > 12 ? 2 : 1;

      for (let k = 0; k <= maxK; k += 0.5) {
        const t = (k * 1000) / maxScale;
        if (t > 1.001) break;
        const a = startAng + t * totalSweep;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        const isMajor = Math.abs(k - Math.round(k)) < 0.01;
        const isRed = k * 1000 >= revLimit * 0.9;

        ctx.strokeStyle = isRed
          ? '#ff4558'
          : isMajor
            ? 'rgba(255, 255, 255, 0.92)'
            : 'rgba(255, 255, 255, 0.38)';
        ctx.lineWidth = isMajor ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(cx + cosA * (R - (isMajor ? 11 : 7)), cy + sinA * (R - (isMajor ? 11 : 7)));
        ctx.lineTo(cx + cosA * (R - 2), cy + sinA * (R - 2));
        ctx.stroke();

        if (isMajor && Math.round(k) % stepK === 0) {
          const lx = cx + cosA * (R - 22);
          const ly = cy + sinA * (R - 22);
          ctx.fillStyle = isRed ? '#ff5868' : 'rgba(240, 248, 255, 0.92)';
          ctx.fillText(String(Math.round(k)), lx, ly);
        }
      }
    }

    // Rev-limit notch
    const cosL = Math.cos(limitAng);
    const sinL = Math.sin(limitAng);
    ctx.strokeStyle = '#ff253b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + cosL * (R - 13), cy + sinL * (R - 13));
    ctx.lineTo(cx + cosL * (R + 3), cy + sinL * (R + 3));
    ctx.stroke();

    // Built-in Circular Boost Gauge in center of Tachometer
    const hasForcedInduction = aspiration === 'TB' || aspiration === 'SC';
    const bR = 36;
    const bStart = Math.PI * 0.78;
    const bSweep = Math.PI * 1.44;

    // Circular boost base track
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.beginPath();
    ctx.arc(cx, cy, bR, bStart, bStart + bSweep);
    ctx.stroke();

    if (hasForcedInduction) {
      const minBar = aspiration === 'TB' ? -0.6 : 0;
      const ceilBar = Math.max(0.8, maxBoostBar || 1.2);
      const barToAng = (b) => {
        const t = Math.max(0, Math.min(1, (b - minBar) / (ceilBar - minBar)));
        return bStart + t * bSweep;
      };
      const zeroAng = barToAng(0);
      const valAng = barToAng(manifoldBar);
      const redAng = barToAng(ceilBar * 0.82);

      // High boost warning zone
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(255, 48, 71, 0.42)';
      ctx.beginPath();
      ctx.arc(cx, cy, bR, redAng, bStart + bSweep);
      ctx.stroke();

      // Active boost / vacuum circular arc
      if (manifoldBar >= 0) {
        const ratio = ceilBar > 0 ? manifoldBar / ceilBar : 0;
        const bColor = ratio > 0.85 ? '#ff3047' : ratio > 0.5 ? '#ffaa2b' : '#38d6ff';
        ctx.strokeStyle = bColor;
        ctx.shadowColor = bColor;
        ctx.shadowBlur = 7;
        ctx.beginPath();
        ctx.arc(cx, cy, bR, zeroAng, valAng);
        ctx.stroke();
        ctx.shadowBlur = 0;
      } else {
        ctx.strokeStyle = 'rgba(120, 175, 240, 0.82)';
        ctx.beginPath();
        ctx.arc(cx, cy, bR, valAng, zeroAng);
        ctx.stroke();
      }

      // 0.0 bar reference notch on inner ring
      const cz = Math.cos(zeroAng);
      const sz = Math.sin(zeroAng);
      ctx.lineCap = 'butt';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + cz * (bR - 5), cy + sz * (bR - 5));
      ctx.lineTo(cx + cz * (bR + 4), cy + sz * (bR + 4));
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(210, 228, 248, 0.85)';
      ctx.font = '700 8.5px Rajdhani, Inter, sans-serif';
      ctx.fillText(aspiration === 'SC' ? 'S/C' : 'BOOST', cx, cy - 13);

      const sign = manifoldBar > 0.005 ? '+' : '';
      const barText = Math.abs(manifoldBar) >= 9.995 ? manifoldBar.toFixed(1) : manifoldBar.toFixed(2);
      ctx.fillStyle = manifoldBar >= ceilBar * 0.85 ? '#ff5868' : '#ffffff';
      ctx.font = '700 14.5px Rajdhani, Inter, sans-serif';
      ctx.fillText(`${sign}${barText}`, cx, cy + 2);

      ctx.fillStyle = 'rgba(205, 224, 245, 0.82)';
      ctx.font = '700 8.5px Rajdhani, Inter, sans-serif';
      ctx.fillText('BAR', cx, cy + 16);
    } else {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(190, 210, 232, 0.65)';
      ctx.font = '700 8.5px Rajdhani, Inter, sans-serif';
      ctx.fillText('BOOST', cx, cy - 9);
      ctx.font = '700 13px Rajdhani, Inter, sans-serif';
      ctx.fillText('N/A', cx, cy + 7);
    }

    // Outer dial label at bottom opening
    ctx.fillStyle = 'rgba(215, 232, 252, 0.82)';
    ctx.font = '700 9px Rajdhani, Inter, sans-serif';
    ctx.fillText(isLowRpmScale ? 'RPM' : 'RPM x1000', cx, cy + 62);
  }

  /**
   * Renders the currently selected MFD page (extensible via MFD_PAGES array).
   */
  _drawActiveMfd(telemetry) {
    const page = MFD_PAGES[this.mfdIndex];
    if (page.id === 'gmeter') {
      this._drawMfdGMeter(telemetry.latG || 0, telemetry.lonG || 0);
      if (this.elMfdSub) {
        this.elMfdSub.textContent = `${Math.hypot(telemetry.latG || 0, telemetry.lonG || 0).toFixed(2)} G`;
      }
    } else if (page.id === 'zoom_map') {
      this._drawMfdZoomMap(telemetry.worldPos, telemetry.heading || 0);
      if (this.elMfdSub) {
        this.elMfdSub.textContent = this._getSurfaceLabel(telemetry.surfaceSample);
      }
    }
  }

  _drawMfdGMeter(latG, lonG) {
    const ctx = this.mfdCtx;
    const W = 144;
    const H = 128;
    const cx = W / 2;
    const cy = H / 2;
    const maxR = 52;

    ctx.clearRect(0, 0, W, H);

    // Concentric rings (0.5G, 1.0G, 1.5G)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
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

    // Live G vector
    const maxG = 1.8;
    const gx = Math.max(-1, Math.min(1, latG / maxG));
    const gy = Math.max(-1, Math.min(1, lonG / maxG));
    const px = cx + gx * maxR;
    const py = cy + gy * maxR;

    ctx.strokeStyle = 'rgba(255, 48, 71, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(px, py);
    ctx.stroke();

    ctx.fillStyle = '#ff3047';
    ctx.shadowColor = 'rgba(255, 48, 71, 0.95)';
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

  /**
   * Heading-up zoomed track radar centered on the player's car (transparent circular mask).
   */
  _drawMfdZoomMap(worldPos, heading) {
    const ctx = this.mfdCtx;
    const W = 144;
    const H = 128;
    const cx = W / 2;
    const cy = H / 2 + 6;
    const radius = 56;

    ctx.clearRect(0, 0, W, H);
    if (!this.mapCache || !worldPos) return;

    const { pts, pitPts } = this.mapCache;
    // Zoom scale: ~230m visible ahead/around
    const zoomScale = 0.28;
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);

    // Transform world (x, z) -> car-local heading-up canvas (px, py)
    // Vehicle forward is (+sinH, +cosH); Left is (+cosH, -sinH); Right is (-cosH, +sinH)
    const toLocalPx = (x, z) => {
      const dx = x - worldPos.x;
      const dz = z - worldPos.z;
      const forwardDist = dx * sinH + dz * cosH;
      const rightDist = -dx * cosH + dz * sinH;
      return [cx + rightDist * zoomScale, cy - forwardDist * zoomScale];
    };

    ctx.save();
    // Circular radar clip
    ctx.beginPath();
    ctx.arc(cx, cy - 6, radius, 0, Math.PI * 2);
    ctx.clip();

    // Subtle radar ring outline
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy - 6, radius - 1, 0, Math.PI * 2);
    ctx.stroke();

    // Pit lane
    if (pitPts.length > 2) {
      ctx.strokeStyle = 'rgba(255, 175, 45, 0.85)';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < pitPts.length; i++) {
        const [px, py] = toLocalPx(pitPts[i].x, pitPts[i].z);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Track ribbon (outer outline + inner crisp road line)
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const [px, py] = toLocalPx(pts[i].x, pts[i].z);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    // Start/Finish marker
    const [sx, sy] = toLocalPx(pts[0].x, pts[0].z);
    ctx.fillStyle = '#38d6ff';
    ctx.fillRect(sx - 3, sy - 3, 6, 6);

    // Player directional arrow (always pointing UP)
    ctx.fillStyle = '#ff253b';
    ctx.shadowColor = 'rgba(255, 37, 59, 0.9)';
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx + 5.5, cy + 5);
    ctx.lineTo(cx, cy + 2);
    ctx.lineTo(cx - 5.5, cy + 5);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.restore();
  }

  _getSurfaceLabel(surfaceSample) {
    if (!surfaceSample) return 'ASPHALT';
    if (surfaceSample.inPitBox) return 'PIT BOX';
    if (surfaceSample.inPitLane) return 'PIT LANE';
    if (surfaceSample.isBridge) return 'OVERPASS';
    if (surfaceSample.surfaceType === 'grass') return 'OFF TRACK';
    if (surfaceSample.surfaceType === 'curb') return 'CURB';
    return 'ASPHALT';
  }

  _drawMiniMap(worldPos, surfaceSample) {
    if (this.elSurfaceTag && surfaceSample) {
      this.elSurfaceTag.className = 'gt-surface-tag';
      const label = this._getSurfaceLabel(surfaceSample);
      this.elSurfaceTag.textContent = label;
      if (surfaceSample.inPitBox || surfaceSample.inPitLane) {
        this.elSurfaceTag.classList.add('pit');
      } else if (surfaceSample.isBridge) {
        this.elSurfaceTag.classList.add('bridge');
      } else if (surfaceSample.surfaceType === 'grass') {
        this.elSurfaceTag.classList.add('offtrack');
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
      ctx.strokeStyle = 'rgba(255, 170, 43, 0.85)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      pitPts.forEach((p, idx) => {
        const [px, py] = toPx(p.x, p.z);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Full circuit track loop
    const step = Math.max(1, Math.floor(pts.length / 260));
    ctx.strokeStyle = 'rgba(240, 248, 255, 0.88)';
    ctx.lineWidth = 2.8;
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
    ctx.fillStyle = '#38d6ff';
    ctx.fillRect(sx - 2.5, sy - 2.5, 5, 5);

    // Live player marker
    if (worldPos) {
      const [cx, cy] = toPx(worldPos.x, worldPos.z);
      ctx.fillStyle = '#ff253b';
      ctx.shadowColor = 'rgba(255, 37, 59, 0.95)';
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _formatLapTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }
}
