import { getCategoryById, getEngineById } from '../config/defaults.js';

function formatDurationMMSS(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatLapTime(sec) {
  if (!Number.isFinite(sec)) return '--:--.---';
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(3).padStart(6, '0');
  return `${String(m).padStart(2, '0')}:${s}`;
}

function formatRecordedDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Manages:
 *  1. Replay Library Modal (list, play, delete saved deterministic replays)
 *  2. Exit-to-Title Save Confirmation Modal ("リプレイを保存しますか？")
 *  3. Live Replay Playback Bar (play/pause, speed 0.5x-4x, restart, camera cycle, progress, exit)
 */
export class ReplayModal {
  constructor(replayManager, handlers) {
    this.replay = replayManager;
    this.handlers = handlers;

    // 1. Replay Library Modal
    this.libraryBackdrop = document.getElementById('modal-replay-list');
    this.libraryListEl = document.getElementById('replay-library-list');
    this.libraryCountEl = document.getElementById('replay-library-count');
    document.getElementById('btn-replay-list-close')?.addEventListener('click', () => {
      this.handlers.onCloseLibrary?.();
    });

    // 2. Save Confirmation Modal
    this.saveBackdrop = document.getElementById('modal-replay-save');
    this.saveSummaryEl = document.getElementById('replay-save-summary');
    document.getElementById('btn-replay-save-yes')?.addEventListener('click', () => {
      this.handlers.onConfirmSave?.();
    });
    document.getElementById('btn-replay-save-no')?.addEventListener('click', () => {
      this.handlers.onDiscardSave?.();
    });
    document.getElementById('btn-replay-save-cancel')?.addEventListener('click', () => {
      this.handlers.onCancelSave?.();
    });

    // 3. Live Replay Playback Control Bar
    this.barEl = document.getElementById('replay-playback-bar');
    this.barPlayBtn = document.getElementById('btn-replay-playpause');
    this.barRestartBtn = document.getElementById('btn-replay-restart');
    this.barSpeedBtn = document.getElementById('btn-replay-speed');
    this.barCamBtn = document.getElementById('btn-replay-cam');
    this.barExitBtn = document.getElementById('btn-replay-exit');
    this.barFillEl = document.getElementById('replay-progress-fill');
    this.barTimeEl = document.getElementById('replay-progress-time');

    this.barPlayBtn?.addEventListener('click', () => this.handlers.onTogglePlayPause?.());
    this.barRestartBtn?.addEventListener('click', () => this.handlers.onRestartPlayback?.());
    this.barSpeedBtn?.addEventListener('click', () => this.handlers.onCycleSpeed?.());
    this.barCamBtn?.addEventListener('click', () => this.handlers.onCycleCamera?.());
    this.barExitBtn?.addEventListener('click', () => this.handlers.onExitPlayback?.());
  }

  async setLibraryVisible(visible) {
    if (!this.libraryBackdrop) return;
    this.libraryBackdrop.classList.toggle('hidden', !visible);
    if (visible) {
      await this.renderLibrary();
    }
  }

  async renderLibrary() {
    if (!this.libraryListEl) return;
    const list = await this.replay.listReplays();
    if (this.libraryCountEl) {
      this.libraryCountEl.textContent = `${list.length} 件`;
    }

    if (list.length === 0) {
      this.libraryListEl.innerHTML = `
        <div class="replay-empty">
          保存されたリプレイはまだありません。<br />
          コース走行後にポーズメニューから「タイトル画面へ」を選ぶと、リプレイを保存できます。
        </div>
      `;
      return;
    }

    this.libraryListEl.innerHTML = list
      .map((rep) => {
        const cat = getCategoryById(rep.initialSetup?.categoryId);
        const eng = getEngineById(rep.initialSetup?.engineTypeId);
        const asp = rep.initialSetup?.aspiration || 'NA';
        const tx = rep.initialSetup?.transmissionType || 'SCT';
        const layoutSuffix = rep.layoutName ? ` · ${rep.layoutName}` : '';
        const tuningTag =
          rep.tuningChangeCount > 0
            ? `<span class="replay-meta-pill tuning">🔧 途中チューニング ×${rep.tuningChangeCount}</span>`
            : '';
        const bestTag =
          rep.bestLapSec
            ? `<span class="replay-meta-pill best">BEST ${formatLapTime(rep.bestLapSec)}</span>`
            : '';

        return `
          <div class="replay-item-card" data-replay-id="${rep.id}">
            <div class="replay-item-info">
              <div class="replay-item-title">
                <strong>${rep.circuitName}${layoutSuffix}</strong>
                <span class="replay-weather-tag">${rep.weatherIcon || ''} ${rep.weatherName || ''}</span>
              </div>
              <div class="replay-item-sub">
                <span>${cat.name} · ${eng.id} ${asp} · ${tx}</span>
                <span>収録 ${formatDurationMMSS(rep.durationSec)}</span>
                <span>${formatRecordedDate(rep.recordedAt)}</span>
              </div>
              <div class="replay-item-tags">
                ${bestTag}
                ${tuningTag}
              </div>
            </div>
            <div class="replay-item-actions">
              <button class="gt-btn-sm gt-btn-accent" data-play-replay="${rep.id}">▶ 再生</button>
              <button class="gt-btn-sm" data-del-replay="${rep.id}" title="削除">🗑</button>
            </div>
          </div>
        `;
      })
      .join('');

    this.libraryListEl.querySelectorAll('[data-play-replay]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const rep = await this.replay.getReplayById(btn.dataset.playReplay);
        if (rep) {
          this.handlers.onPlayReplay?.(rep);
        }
      });
    });

    this.libraryListEl.querySelectorAll('[data-del-replay]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await this.replay.deleteReplay(btn.dataset.delReplay);
        await this.renderLibrary();
        this.handlers.onToast?.('リプレイを削除しました');
      });
    });
  }

  setSaveDialogVisible(visible, summary = null) {
    if (!this.saveBackdrop) return;
    this.saveBackdrop.classList.toggle('hidden', !visible);
    if (visible && summary && this.saveSummaryEl) {
      const cat = getCategoryById(summary.initialSetup?.categoryId);
      const eng = getEngineById(summary.initialSetup?.engineTypeId);
      const asp = summary.initialSetup?.aspiration || 'NA';
      const layoutSuffix = summary.layoutName ? ` [${summary.layoutName}]` : '';
      this.saveSummaryEl.innerHTML = `
        <div class="replay-save-grid">
          <div><span>コース</span><strong>${summary.circuitName}${layoutSuffix}</strong></div>
          <div><span>天候</span><strong>${summary.weatherIcon || ''} ${summary.weatherName}</strong></div>
          <div><span>マシン</span><strong>${cat.name} · ${eng.id} ${asp}</strong></div>
          <div><span>走行時間</span><strong>${formatDurationMMSS(summary.durationSec)}</strong></div>
          <div><span>ベストラップ</span><strong>${formatLapTime(summary.bestLapSec)}</strong></div>
          <div><span>走行中チューニング</span><strong>${summary.tuningChangeCount} 回</strong></div>
        </div>
      `;
    }
  }

  setPlaybackBarVisible(visible) {
    if (!this.barEl) return;
    this.barEl.classList.toggle('hidden', !visible);
  }

  updatePlaybackBar(progress, cameraName) {
    if (!this.barEl || !progress) return;
    if (this.barFillEl) {
      this.barFillEl.style.width = `${(progress.frac * 100).toFixed(1)}%`;
    }
    if (this.barTimeEl) {
      this.barTimeEl.textContent = `${formatDurationMMSS(progress.currentSec)} / ${formatDurationMMSS(progress.totalSec)}`;
    }
    if (this.barPlayBtn) {
      this.barPlayBtn.textContent = progress.finished ? '↻ もう一度' : progress.paused ? '▶ 再生' : '⏸ 一時停止';
    }
    if (this.barSpeedBtn) {
      this.barSpeedBtn.textContent = `${progress.speed}x`;
    }
    if (this.barCamBtn && cameraName) {
      this.barCamBtn.textContent = `📷 ${cameraName}`;
    }
  }
}
