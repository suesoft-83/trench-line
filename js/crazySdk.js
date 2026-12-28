// CrazyGames SDK v3 Wrapper with audio auto-mute & standalone preview fallback

import { sound } from "./audio.js";

class CrazyGamesWrapper {
  constructor() {
    this.sdk = null;
    this.initialized = false;
    this.isLive = false;
    this.adInProgress = false;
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
      this.adInProgress = true;
      this.gameplayStop();
      sound.setAdMuted(true);
      this.sdk.ad.requestAd("midgame", {
        adStarted: () => {
          sound.setAdMuted(true);
        },
        adFinished: () => {
          this.adInProgress = false;
          sound.setAdMuted(false);
          this.gameplayStart();
          onDone?.();
        },
        adError: () => {
          this.adInProgress = false;
          sound.setAdMuted(false);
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
    this.adInProgress = true;

    if (this.isLive && this.sdk?.ad?.requestAd) {
      this.gameplayStop();
      sound.setAdMuted(true);
      this.sdk.ad.requestAd("rewarded", {
        adStarted: () => {
          sound.setAdMuted(true);
        },
        adFinished: () => {
          this.adInProgress = false;
          sound.setAdMuted(false);
          this.gameplayStart();
          onReward?.();
        },
        adError: () => {
          this.adInProgress = false;
          sound.setAdMuted(false);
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
      this.adInProgress = false;
      onReward?.();
      return;
    }

    sound.setAdMuted(true);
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
        sound.setAdMuted(false);
        this.adInProgress = false;
        onReward?.();
      }
    };
    requestAnimationFrame(step);
  }
}

export const crazySdk = new CrazyGamesWrapper();
