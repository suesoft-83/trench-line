// Procedural Web Audio API sound effects (CrazyGames QA compliant: auto-suspends on hidden/ad)

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterBus = null;
    this.muted = false;
    this.adMuted = false;
    this.hiddenMuted = false;
    this.platformMuted = false;
    this.lastPlayed = {};

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        this.setHiddenMuted(document.hidden);
      });
    }
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        if (typeof this.ctx.createDynamicsCompressor === "function") {
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.value = -14;
          comp.knee.value = 12;
          comp.ratio.value = 8;
          comp.attack.value = 0.003;
          comp.release.value = 0.14;
          const masterGain = this.ctx.createGain();
          masterGain.gain.value = 0.85;
          comp.connect(masterGain);
          masterGain.connect(this.ctx.destination);
          this.masterBus = comp;
        } else {
          this.masterBus = this.ctx.destination;
        }
      }
    }
    this.syncContextState();
  }

  isEffectivelyMuted() {
    return this.muted || this.adMuted || this.hiddenMuted || this.platformMuted;
  }

  setPlatformMuted(m) {
    this.platformMuted = !!m;
    this.syncContextState();
  }

  syncContextState() {
    if (!this.ctx) return;
    if (this.isEffectivelyMuted()) {
      if (this.ctx.state === "running") {
        this.ctx.suspend().catch(() => {});
      }
    } else if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(m) {
    this.muted = !!m;
    this.syncContextState();
  }

  setAdMuted(m) {
    this.adMuted = !!m;
    this.syncContextState();
  }

  setHiddenMuted(m) {
    this.hiddenMuted = !!m;
    this.syncContextState();
  }

  canPlay(key, minGapMs = 60) {
    if (this.isEffectivelyMuted() || !this.ctx || this.ctx.state !== "running") return false;
    const now = performance.now();
    if (this.lastPlayed[key] && now - this.lastPlayed[key] < minGapMs) return false;
    this.lastPlayed[key] = now;
    return true;
  }

  noiseBurst(duration, filterFreq, gainVal, filterType = "bandpass") {
    const ctx = this.ctx;
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.5);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterBus || ctx.destination);
    src.start();
  }

  tone(freqStart, freqEnd, duration, type = "square", gainVal = 0.08) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    const t = ctx.currentTime;
    osc.frequency.setValueAtTime(freqStart, t);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);
    }
    gain.gain.setValueAtTime(gainVal, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(this.masterBus || ctx.destination);
    osc.start(t);
    osc.stop(t + duration);
  }

  jitter(base, pct = 0.1) {
    return base * (1 + (Math.random() * 2 - 1) * pct);
  }

  playShot() {
    if (!this.canPlay("shot", 70)) return;
    this.noiseBurst(0.055, this.jitter(1850, 0.12), 0.055, "bandpass");
  }

  playMachineGun() {
    if (!this.canPlay("mg", 52)) return;
    this.noiseBurst(0.038, this.jitter(2150, 0.1), 0.04, "bandpass");
  }

  playExplosion(big = false) {
    if (!this.canPlay(big ? "bigboom" : "boom", big ? 110 : 85)) return;
    this.noiseBurst(big ? 0.36 : 0.2, this.jitter(big ? 260 : 420, 0.1), big ? 0.16 : 0.095, "lowpass");
    this.tone(this.jitter(big ? 110 : 150, 0.1), 30, big ? 0.32 : 0.16, "sawtooth", big ? 0.095 : 0.05);
    // Layered low-end sub-bass thump for artillery & heavy cannon
    if (big) this.tone(68, 24, 0.38, "sine", 0.13);
  }

  playMasteryChime() {
    if (!this.canPlay("mastery", 200)) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      setTimeout(() => {
        if (!this.isEffectivelyMuted() && this.ctx && this.ctx.state === "running") {
          this.tone(freq, freq * 1.005, 0.22, "triangle", 0.075);
        }
      }, i * 65);
    });
  }

  playArtilleryWhistle() {
    if (!this.canPlay("artw", 250)) return;
    this.tone(1300, 380, 0.42, "sine", 0.055);
  }

  playWhistle() {
    if (!this.canPlay("whistle", 300)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(2450, t);
    lfo.frequency.setValueAtTime(26, t);
    lfoGain.gain.setValueAtTime(140, t);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    gain.gain.setValueAtTime(0.085, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    osc.connect(gain);
    gain.connect(this.masterBus || ctx.destination);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + 0.55);
    lfo.stop(t + 0.55);
  }

  playBond() {
    if (!this.canPlay("bond", 130)) return;
    this.tone(880, 1320, 0.07, "triangle", 0.04);
  }

  playUpgrade() {
    if (!this.canPlay("upg", 50)) return;
    this.tone(520, 780, 0.08, "triangle", 0.065);
  }

  playCrateReveal(rarity = "common") {
    if (!this.canPlay("crate", 200)) return;
    const notes = rarity === "legendary"
      ? [523, 659, 784, 1046]
      : rarity === "epic"
      ? [440, 554, 659, 880]
      : [392, 523, 659];
    notes.forEach((n, idx) => {
      setTimeout(() => {
        if (!this.isEffectivelyMuted() && this.ctx && this.ctx.state === "running") {
          this.tone(n, n * 1.01, 0.18, "triangle", 0.075);
        }
      }, idx * 85);
    });
  }

  playBreakthroughHorn() {
    if (!this.canPlay("bthorn", 500)) return;
    // Warm WW1 brass bugle charge triad routed through master compressor
    const notes = [
      { f: 293.66, d: 0.14, t: 0 },
      { f: 369.99, d: 0.14, t: 100 },
      { f: 440.0, d: 0.18, t: 200 },
      { f: 587.33, d: 0.42, t: 310 }
    ];
    for (const n of notes) {
      setTimeout(() => {
        if (!this.isEffectivelyMuted() && this.ctx && this.ctx.state === "running") {
          this.tone(n.f, n.f * 1.006, n.d, "sawtooth", 0.055);
          this.tone(n.f * 0.5, n.f * 0.503, n.d, "triangle", 0.05);
        }
      }, n.t);
    }
  }

  playVictory() {
    if (!this.canPlay("win", 300)) return;
    [392, 523, 659].forEach((n, i) => {
      setTimeout(() => {
        if (!this.isEffectivelyMuted() && this.ctx && this.ctx.state === "running") {
          this.tone(n, n, 0.14, "square", 0.045);
        }
      }, i * 80);
    });
  }
}

export const sound = new SoundEngine();
