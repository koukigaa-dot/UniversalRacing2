/**
 * SampledEnginePlayer — Real-Recorded Multi-RPM Engine Audio Sampler
 *
 * Plays real-world RPM-sampled audio files (MP3 / WAV / OGG) with motorsport-grade fidelity:
 *  1. Automatic MP3 encoder-padding removal & steady-state segment extraction (handles 2-minute recordings lightly!)
 *  2. Equal-power overlap crossfade loop welding (~75 ms) for 100% click-free, gap-free infinite loops
 *  3. Per-layer RMS loudness normalization so crossfades across RPM bands have zero volume bumps
 *  4. Equal-power adjacent-layer crossfading + exact ratio pitch tracking + live Doppler shift
 *  5. Throttle-reactive on-load / off-load tonal shaping + high-RPM ignition-cut rev limiter stutter
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Extracts the cleanest steady-state segment from a decoded AudioBuffer, strips MP3 leading/trailing
 * silence padding, welds a seamless equal-power crossfade loop, and normalizes RMS loudness.
 */
export function buildSeamlessLoopBuffer(audioCtx, decodedBuffer, options = {}) {
  const sr = decodedBuffer.sampleRate;
  const numCh = decodedBuffer.numberOfChannels;
  const totalLen = decodedBuffer.length;
  const targetRms = options.targetRms ?? 0.25;
  const maxLoopSec = options.maxLoopSec ?? 3.2;
  const xfadeSec = options.xfadeSec ?? 0.075;

  // 1. Compute 50ms-window RMS envelope on channel 0 to locate the active steady-state region
  const ch0 = decodedBuffer.getChannelData(0);
  const winLen = Math.max(256, Math.round(sr * 0.05));
  const numWins = Math.max(1, Math.floor(totalLen / winLen));
  const winRms = new Float32Array(numWins);
  const sortedRms = [];

  for (let w = 0; w < numWins; w++) {
    const start = w * winLen;
    const end = Math.min(totalLen, start + winLen);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = ch0[i];
      sumSq += s * s;
    }
    const r = Math.sqrt(sumSq / Math.max(1, end - start));
    winRms[w] = r;
    sortedRms.push(r);
  }
  sortedRms.sort((a, b) => a - b);
  const refRms = sortedRms[Math.floor(sortedRms.length * 0.85)] || 0.05;
  const activeThresh = refRms * 0.38;

  let firstActiveWin = 0;
  while (firstActiveWin < numWins - 1 && winRms[firstActiveWin] < activeThresh) {
    firstActiveWin++;
  }
  let lastActiveWin = numWins - 1;
  while (lastActiveWin > firstActiveWin && winRms[lastActiveWin] < activeThresh) {
    lastActiveWin--;
  }

  // Skip an extra ~120ms inside both ends to avoid any MP3 fade-in/fade-out or encoder transient
  const insetWins = Math.min(3, Math.floor((lastActiveWin - firstActiveWin) * 0.12));
  const safeStartWin = Math.min(lastActiveWin, firstActiveWin + insetWins);
  const safeEndWin = Math.max(safeStartWin + 1, lastActiveWin - insetWins);

  const safeStartSample = safeStartWin * winLen;
  const safeEndSample = Math.min(totalLen, (safeEndWin + 1) * winLen);
  const safeLen = Math.max(Math.min(totalLen, Math.round(sr * 0.4)), safeEndSample - safeStartSample);

  const xfadeSamples = Math.min(Math.round(sr * xfadeSec), Math.floor(safeLen * 0.22));
  const desiredSegSamples = Math.min(safeLen, Math.round(sr * maxLoopSec) + xfadeSamples);

  // If recording is longer than desired loop (e.g. 2-minute 4000rpm sample), pick the steadiest window near the center
  let segStart = safeStartSample;
  if (safeLen > desiredSegSamples + winLen * 4) {
    const centerStart = safeStartSample + Math.floor((safeLen - desiredSegSamples) * 0.5);
    const searchSpan = Math.min(safeLen - desiredSegSamples, Math.round(sr * 8));
    const step = Math.max(winLen, Math.floor(searchSpan / 10));
    let bestStart = centerStart;
    let bestVar = Infinity;
    const minSearch = Math.max(safeStartSample, centerStart - Math.floor(searchSpan * 0.5));
    const maxSearch = Math.min(safeEndSample - desiredSegSamples, minSearch + searchSpan);

    for (let cand = minSearch; cand <= maxSearch; cand += step) {
      const wA = Math.floor(cand / winLen);
      const wB = Math.min(numWins - 1, Math.floor((cand + desiredSegSamples) / winLen));
      let mean = 0;
      let count = 0;
      for (let w = wA; w <= wB; w++) {
        mean += winRms[w];
        count++;
      }
      mean /= Math.max(1, count);
      if (mean < refRms * 0.55) continue;
      let variance = 0;
      for (let w = wA; w <= wB; w++) {
        const d = winRms[w] - mean;
        variance += d * d;
      }
      variance /= Math.max(1, count);
      if (variance < bestVar) {
        bestVar = variance;
        bestStart = cand;
      }
    }
    segStart = bestStart;
  }

  // 2. Weld seamless equal-power crossfade loop into a clean new AudioBuffer
  const outLen = Math.max(256, desiredSegSamples - xfadeSamples);
  const outBuf = audioCtx.createBuffer(numCh, outLen, sr);

  let totalSumSq = 0;
  let totalPeak = 0;

  for (let ch = 0; ch < numCh; ch++) {
    const src = decodedBuffer.getChannelData(ch);
    const dst = outBuf.getChannelData(ch);

    // Overlap-add last xfadeSamples onto the first xfadeSamples with equal-power cos/sin curves
    for (let i = 0; i < xfadeSamples; i++) {
      const t = i / Math.max(1, xfadeSamples);
      const fadeIn = Math.sin(t * Math.PI * 0.5);
      const fadeOut = Math.cos(t * Math.PI * 0.5);
      const headSample = src[segStart + i] || 0;
      const tailSample = src[segStart + outLen + i] || 0;
      const val = headSample * fadeIn + tailSample * fadeOut;
      dst[i] = val;
      totalSumSq += val * val;
      const a = Math.abs(val);
      if (a > totalPeak) totalPeak = a;
    }

    for (let i = xfadeSamples; i < outLen; i++) {
      const val = src[segStart + i] || 0;
      dst[i] = val;
      totalSumSq += val * val;
      const a = Math.abs(val);
      if (a > totalPeak) totalPeak = a;
    }
  }

  // 3. Normalize RMS loudness across all RPM sample layers (with peak safety ceiling)
  const rms = Math.sqrt(totalSumSq / Math.max(1, outLen * numCh));
  let gain = rms > 1e-4 ? targetRms / rms : 1.0;
  if (totalPeak * gain > 0.92) {
    gain = 0.92 / Math.max(1e-4, totalPeak);
  }
  gain = clamp(gain, 0.15, 4.5);

  for (let ch = 0; ch < numCh; ch++) {
    const dst = outBuf.getChannelData(ch);
    for (let i = 0; i < outLen; i++) {
      dst[i] *= gain;
    }
  }

  return outBuf;
}

export class SampledEnginePlayer {
  constructor(audioCtx, destinationNode) {
    this.ctx = audioCtx;
    this.destination = destinationNode;

    // Cache decoded & loop-welded banks by engineTypeId: Map<string, { layers: Array<{rpm, gainScale, buffer}>, masterGain }>
    this.bankCache = new Map();
    this.loadingPromises = new Map();

    // Currently active engine bank & live looping Web Audio nodes
    this.activeEngineId = null;
    this.activeBank = null;
    this.activeNodes = []; // [{ rpm, gainScale, source, gain }]
    this.ready = false;
    this.revCutPhase = 0;

    // Output tone-shaping chain: layerSum -> loadLP -> presenceEQ -> dynamicGain -> busGain -> destination
    this.layerSum = this.ctx.createGain();
    this.layerSum.gain.value = 1.0;

    this.loadLP = this.ctx.createBiquadFilter();
    this.loadLP.type = 'lowpass';
    this.loadLP.frequency.value = 16000;
    this.loadLP.Q.value = 0.72;

    this.presenceEQ = this.ctx.createBiquadFilter();
    this.presenceEQ.type = 'peaking';
    this.presenceEQ.frequency.value = 3100;
    this.presenceEQ.Q.value = 0.9;
    this.presenceEQ.gain.value = 1.5;

    this.dynamicGain = this.ctx.createGain();
    this.dynamicGain.gain.value = 0.85;

    this.busGain = this.ctx.createGain();
    this.busGain.gain.value = 0.0001;

    this.layerSum.connect(this.loadLP);
    this.loadLP.connect(this.presenceEQ);
    this.presenceEQ.connect(this.dynamicGain);
    this.dynamicGain.connect(this.busGain);
    this.busGain.connect(this.destination);
  }

  async _loadBank(engineId, sampleBankCfg) {
    if (this.bankCache.has(engineId)) {
      return this.bankCache.get(engineId);
    }
    if (this.loadingPromises.has(engineId)) {
      return this.loadingPromises.get(engineId);
    }

    const promise = (async () => {
      const sorted = [...sampleBankCfg.layers].sort((a, b) => a.rpm - b.rpm);
      const decodedLayers = await Promise.all(
        sorted.map(async (layer) => {
          const resp = await fetch(layer.url);
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status} loading ${layer.url}`);
          }
          const arrBuf = await resp.arrayBuffer();
          const rawBuf = await this.ctx.decodeAudioData(arrBuf);
          const loopBuf = buildSeamlessLoopBuffer(this.ctx, rawBuf, {
            targetRms: 0.25,
            maxLoopSec: 3.2,
            xfadeSec: 0.075,
          });
          return {
            rpm: layer.rpm,
            gainScale: layer.gainScale ?? 1.0,
            buffer: loopBuf,
          };
        })
      );

      const bank = {
        masterGain: sampleBankCfg.masterGain ?? 1.0,
        layers: decodedLayers,
      };
      this.bankCache.set(engineId, bank);
      this.loadingPromises.delete(engineId);
      return bank;
    })().catch((err) => {
      this.loadingPromises.delete(engineId);
      console.warn(`[SampledEnginePlayer] Failed to load bank ${engineId}:`, err?.message || err);
      return null;
    });

    this.loadingPromises.set(engineId, promise);
    return promise;
  }

  _stopActiveSources() {
    for (const item of this.activeNodes) {
      try {
        item.source.stop();
      } catch {
        // already stopped
      }
      try {
        item.source.disconnect();
        item.gain.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeNodes = [];
    this.activeBank = null;
    this.ready = false;
  }

  _startBankSources(bank) {
    this._stopActiveSources();
    const now = this.ctx.currentTime;
    this.activeBank = bank;

    for (let i = 0; i < bank.layers.length; i++) {
      const layer = bank.layers[i];
      const src = this.ctx.createBufferSource();
      src.buffer = layer.buffer;
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = layer.buffer.duration;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);

      src.connect(g);
      g.connect(this.layerSum);

      // Stagger start offsets across layers to prevent comb/flanging phase correlation during crossfades
      const offset = ((i * 0.37) % 1) * Math.max(0.01, layer.buffer.duration - 0.05);
      src.start(now, offset);

      this.activeNodes.push({
        rpm: layer.rpm,
        gainScale: layer.gainScale,
        source: src,
        gain: g,
      });
    }
    this.ready = true;
  }

  /**
   * Loads (if not cached) and activates a multi-RPM sample bank for `engineId`.
   * Calls `onReady(true)` once live loops are running so SoundEngine can crossfade seamlessly.
   */
  async activate(engineId, sampleBankCfg, onReady = null) {
    this.activeEngineId = engineId;
    const bank = await this._loadBank(engineId, sampleBankCfg);
    // Abort if user switched away to another engine while files were decoding
    if (this.activeEngineId !== engineId) return false;
    if (!bank) {
      this.deactivate();
      if (onReady) onReady(false);
      return false;
    }

    if (this.activeBank !== bank || !this.ready) {
      this._startBankSources(bank);
    }
    const now = this.ctx.currentTime;
    this.busGain.gain.setTargetAtTime(bank.masterGain, now, 0.045);
    if (onReady) onReady(true);
    return true;
  }

  deactivate() {
    this.activeEngineId = null;
    const now = this.ctx.currentTime;
    this.busGain.gain.setTargetAtTime(0.0001, now, 0.04);
    this.ready = false;
  }

  /**
   * Per-frame multi-RPM equal-power crossfade, pitch tracking, Doppler shift, load EQ, & rev limiter.
   */
  update(rpm, idleRpm, revLimit, throttle, dopplerRatio, dt) {
    if (!this.ready || this.activeNodes.length === 0) return;
    const now = this.ctx.currentTime;
    const nodes = this.activeNodes;
    const n = nodes.length;
    const safeRpm = Math.max(400, rpm || idleRpm || 4000);
    const dop = clamp(dopplerRatio || 1.0, 0.55, 1.85);
    const thr = clamp(throttle || 0, 0, 1);
    const rpmFrac = clamp((safeRpm - (idleRpm || 1000)) / Math.max(500, (revLimit || 18000) - (idleRpm || 1000)), 0, 1.05);

    // Find bracketing RPM sample layers for equal-power crossfade
    let lowIdx = 0;
    let highIdx = 0;
    let mix = 0;

    if (safeRpm <= nodes[0].rpm) {
      lowIdx = 0;
      highIdx = 0;
      mix = 0;
    } else if (safeRpm >= nodes[n - 1].rpm) {
      lowIdx = n - 1;
      highIdx = n - 1;
      mix = 0;
    } else {
      for (let i = 0; i < n - 1; i++) {
        if (safeRpm >= nodes[i].rpm && safeRpm <= nodes[i + 1].rpm) {
          lowIdx = i;
          highIdx = i + 1;
          mix = (safeRpm - nodes[i].rpm) / Math.max(1, nodes[i + 1].rpm - nodes[i].rpm);
          break;
        }
      }
    }

    const wLow = lowIdx === highIdx ? 1.0 : Math.cos(mix * Math.PI * 0.5);
    const wHigh = lowIdx === highIdx ? 0.0 : Math.sin(mix * Math.PI * 0.5);

    for (let i = 0; i < n; i++) {
      const node = nodes[i];
      let targetGain = 0.0001;
      if (i === lowIdx) {
        targetGain = Math.max(0.0001, wLow * node.gainScale);
      } else if (i === highIdx) {
        targetGain = Math.max(0.0001, wHigh * node.gainScale);
      }

      // Only modulate playbackRate actively on audible layers (and gently keep neighbors synced)
      const rate = clamp((safeRpm / node.rpm) * dop, 0.25, 3.8);
      node.source.playbackRate.setTargetAtTime(rate, now, 0.012);
      node.gain.gain.setTargetAtTime(targetGain, now, 0.022);
    }

    // Authentic on-load vs off-load tonal shaping (full scream on WOT, tighter darker engine braking off throttle!)
    const lpCutoff = clamp((4400 + thr * 14100 + rpmFrac * 2400) * Math.min(1.2, dop), 2600, 19500);
    this.loadLP.frequency.setTargetAtTime(lpCutoff, now, 0.028);

    const presGainDb = -1.6 + thr * 4.2 + rpmFrac * 1.0;
    this.presenceEQ.gain.setTargetAtTime(presGainDb, now, 0.03);

    // High-RPM F1 ignition-cut rev limiter stutter (~26 Hz)
    let revCutMult = 1.0;
    if (safeRpm >= revLimit * 0.988 && thr > 0.2) {
      this.revCutPhase += dt * 26 * dop * Math.PI * 2;
      revCutMult = Math.sin(this.revCutPhase) > -0.1 ? 1.0 : 0.20;
    }

    const loadVol = (0.64 + 0.36 * Math.pow(thr, 0.72) + 0.14 * rpmFrac) * revCutMult;
    this.dynamicGain.gain.setTargetAtTime(loadVol, now, 0.018);
  }
}
