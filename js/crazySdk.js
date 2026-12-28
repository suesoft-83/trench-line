// CrazyGames SDK v3 Wrapper with audio auto-mute, combat/timer ad-pause & standalone preview fallback

import { sound } from "./audio.js";

class CrazyGamesWrapper {
  constructor() {
    this.sdk = null;
    this.initialized = false;
    this.isLive = false;
    this.adInProgress = false;
    this.adStartedAt = 0;
    this.pauseListener = null;
  }

  setPauseListener(fn) {
    this.pauseListener = typeof fn === "function" ? fn : null;
  }

  _beginAdPause() {
    this.adInProgress = true;
    this.adStartedAt = Date.now();
    sound.setAdMuted(true);
    this.pauseListener?.(true, 0);
  }

  _endAdPause() {
    const pausedMs = this.adStartedAt > 0 ? Math.max(0, Date.now() - this.adStartedAt) : 0;
    this.adInProgress = false;
    this.adStartedAt = 0;
    sound.setAdMuted(false);
    this.pauseListener?.(false, pausedMs);
  }

  async init() {
    if (this.initialized) return;
    this.initialized = true;
    try {
      if (window.CrazyGames && window.CrazyGames.SDK) {
        this.sdk = window.CrazyGames.SDK;
        if (typeof this.sdk.init === "function") {
          await this.sdk.init();
        }
        // CrazyGames SDK v3: sync platform frame mute state
        if (typeof this.sdk.game?.settings?.muteAudio === "boolean") {
          sound.setPlatformMuted(this.sdk.game.settings.muteAudio);
        }
        if (typeof this.sdk.game?.addSettingsChangeListener === "function") {
          this.sdk.game.addSettingsChangeListener((newSettings) => {
            if (typeof newSettings?.muteAudio === "boolean") {
              sound.setPlatformMuted(newSettings.muteAudio);
            }
          });
        }
        this.isLive = true;
      }
    } catch {
      this.isLive = false;
      this.sdk = null;
    }
  }

  gameplayStart() {
    try {
      this.sdk?.game?.gameplayStart?.();
    } catch {}
  }

  gameplayStop() {
    try {
      this.sdk?.game?.gameplayStop?.();
    } catch {}
  }

  happytime() {
    try {
      this.sdk?.game?.happytime?.();
    } catch {}
  }

  requestMidgameAd(onDone) {
    if (this.adInProgress) {
      onDone?.();
      return;
    }
    if (this.isLive && this.sdk?.ad?.requestAd) {
      this.gameplayStop();
      this._beginAdPause();
      this.sdk.ad.requestAd("midgame", {
        adStarted: () => {
          sound.setAdMuted(true);
        },
        adFinished: () => {
          this._endAdPause();
          this.gameplayStart();
          onDone?.();
        },
        adError: () => {
          this._endAdPause();
          this.gameplayStart();
          onDone?.();
        }
      });
    } else {
      onDone?.();
    }
  }

  requestRewardedAd(label, onReward, onCancel) {
    if (this.adInProgress) return;

    if (this.isLive && this.sdk?.ad?.requestAd) {
      this.gameplayStop();
      this._beginAdPause();
      this.sdk.ad.requestAd("rewarded", {
        adStarted: () => {
          sound.setAdMuted(true);
        },
        adFinished: () => {
          this._endAdPause();
          this.gameplayStart();
          onReward?.();
        },
        adError: () => {
          this._endAdPause();
          this.gameplayStart();
          onCancel?.();
        }
      });
      return;
    }

    // Standalone / GitHub Pages preview fallback: 1.5s simulated radio signal boost
    const overlay = document.getElementById("ad-preview-overlay");
    const labelEl = document.getElementById("ad-preview-label");
    const fillEl = document.getElementById("ad-preview-fill");
    if (!overlay || !labelEl || !fillEl) {
      onReward?.();
      return;
    }

    this._beginAdPause();
    labelEl.textContent = label || "Receiving Supply Transmission...";
    fillEl.style.width = "0%";
    overlay.classList.remove("hidden");

    const start = performance.now();
    const duration = 1500;

    const step = (now) => {
      const pct = Math.min(1, (now - start) / duration);
      fillEl.style.width = `${Math.round(pct * 100)}%`;
      if (pct < 1) {
        requestAnimationFrame(step);
      } else {
        overlay.classList.add("hidden");
        this._endAdPause();
        onReward?.();
      }
    };
    requestAnimationFrame(step);
  }
}

export const crazySdk = new CrazyGamesWrapper();
