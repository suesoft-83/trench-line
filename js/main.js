// Entry point for TRENCH LINE: No Man's Land

import { loadState, saveState, ensureDailyOrders, computeOfflineEarnings } from "./state.js";
import { CombatEngine, FIELD_W, FIELD_H } from "./combat.js";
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

  const unlockOnce = () => {
    sound.unlock();
    window.removeEventListener("pointerdown", unlockOnce);
    window.removeEventListener("keydown", unlockOnce);
  };
  window.addEventListener("pointerdown", unlockOnce);
  window.addEventListener("keydown", unlockOnce);

  // Tap/click on canvas: 1) pop clickable Gold Bonus Crates, 2) call Artillery if ready, 3) fire snappy Support Shot!
  canvas.addEventListener("pointerdown", (e) => {
    sound.unlock();
    const rect = canvas.getBoundingClientRect();
    const fieldX = ((e.clientX - rect.left) / rect.width) * FIELD_W;
    const fieldY = ((e.clientY - rect.top) / rect.height) * FIELD_H;

    if (engine.tryTapParachute(fieldX, fieldY)) {
      ui.markDirty();
      return;
    }

    if (engine.state.abilities.artilleryCd <= 0) {
      engine.triggerArtillery(fieldX, false);
      ui.el.artilleryHint.classList.add("hidden");
      ui.toast("💥 Artillery Barrage on target!");
    } else {
      engine.triggerSupportShot(fieldX);
    }
  });

  if (offlineInfo) {
    ui.openOfflineModal(offlineInfo);
  }

  crazySdk.gameplayStart();

  setInterval(() => saveState(engine.state), 5000);
  window.addEventListener("beforeunload", () => saveState(engine.state));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveState(engine.state);
  });

  window.__TRENCH_GAME__ = { engine, ui };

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
