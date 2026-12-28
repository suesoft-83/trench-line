// Entry point for TRENCH LINE: No Man's Land

import { loadState, saveState, ensureDailyOrders, computeOfflineEarnings } from "./state.js";
import { CombatEngine, FIELD_W } from "./combat.js";
import { BattleRenderer } from "./renderer.js";
import { UIManager } from "./ui.js";
import { sound } from "./audio.js";
import { crazySdk } from "./crazySdk.js";

async function boot() {
  await crazySdk.init();

  const state = loadState();
  ensureDailyOrders(state);
  sound.setMuted(state.muted);

  const offlineInfo = computeOfflineEarnings(state);

  const canvas = document.getElementById("battle-canvas");
  const renderer = new BattleRenderer(canvas);

  let ui = null;
  const engine = new CombatEngine(state, (type, payload) => {
    if (!ui) return;
    if (type === "toast") ui.toast(payload);
    if (type === "sectorCleared") ui.markDirty();
  });

  ui = new UIManager(engine);

  // Unlock Web Audio on first user interaction
  const unlockOnce = () => {
    sound.unlock();
    window.removeEventListener("pointerdown", unlockOnce);
    window.removeEventListener("keydown", unlockOnce);
  };
  window.addEventListener("pointerdown", unlockOnce);
  window.addEventListener("keydown", unlockOnce);

  // Tap/click on canvas to aim & fire Artillery Barrage
  canvas.addEventListener("pointerdown", (e) => {
    sound.unlock();
    if (engine.state.abilities.artilleryCd > 0) return;
    const rect = canvas.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const fieldX = relX * FIELD_W;
    if (engine.artilleryTargeting) {
      engine.triggerArtillery(fieldX, false);
      ui.el.artilleryHint.classList.add("hidden");
      ui.toast("💥 Artillery Barrage on target!");
    } else {
      // Quick-tap battlefield when artillery is ready also fires directly!
      engine.triggerArtillery(fieldX, false);
      ui.toast("💥 Artillery Barrage on target!");
    }
  });

  if (offlineInfo) {
    ui.openOfflineModal(offlineInfo);
  }

  crazySdk.gameplayStart();

  // Auto-save every 5 seconds + on page hide
  setInterval(() => saveState(engine.state), 5000);
  window.addEventListener("beforeunload", () => saveState(engine.state));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveState(engine.state);
  });

  // Expose debug handle for automated verification
  window.__TRENCH_GAME__ = { engine, ui };

  // Main animation loop
  let last = performance.now();
  let hudAccum = 0;

  function frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;

    engine.update(dt);
    renderer.render(engine);

    hudAccum += dt;
    if (hudAccum >= 0.1) {
      hudAccum = 0;
      ui.updateHud();
    }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot();
