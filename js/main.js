// Entry point for TRENCH LINE: No Man's Land (Round 4: Ad Pause/Timer Freeze, Background Return Offline, Desktop Hotkeys)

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

  // Freeze combat & preserve 2x War Bonds timer during CrazyGames ad playback
  crazySdk.setPauseListener((paused, pausedMs) => {
    if (!paused && pausedMs > 0) {
      if (engine.state.boost2xUntil > Date.now() - pausedMs) {
        engine.state.boost2xUntil += pausedMs;
      }
    }
  });

  const unlockOnce = () => {
    sound.unlock();
    window.removeEventListener("pointerdown", unlockOnce);
    window.removeEventListener("keydown", unlockOnce);
  };
  window.addEventListener("pointerdown", unlockOnce);
  window.addEventListener("keydown", unlockOnce);

  // Desktop Hotkeys (1 = Whistle, 2 = Artillery, 3 = Supply, M = Mute, Esc = Close Modal / Cancel Target)
  window.addEventListener("keydown", (e) => {
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === "Escape") {
      if (!ui.el.modalBackdrop.classList.contains("hidden")) {
        ui.closeModal();
      } else if (engine.artilleryTargeting) {
        engine.artilleryTargeting = false;
        ui.el.artilleryHint.classList.add("hidden");
      }
      return;
    }

    // Ignore combat hotkeys while a modal or ad is open
    if (!ui.el.modalBackdrop.classList.contains("hidden") || crazySdk.adInProgress) return;

    if (e.key === "1") {
      sound.unlock();
      if (engine.triggerWhistle()) ui.toast("📯 Whistle Charge!");
    } else if (e.key === "2") {
      sound.unlock();
      if (engine.state.abilities.artilleryCd <= 0) {
        engine.triggerArtillery(null, false);
        ui.el.artilleryHint.classList.add("hidden");
        ui.toast("💥 Artillery Barrage fired!");
      }
    } else if (e.key === "3") {
      sound.unlock();
      if (engine.triggerSupplyDrop()) ui.toast("🪂 Supply Drop inbound!");
    } else if (e.key === "m" || e.key === "M") {
      sound.unlock();
      engine.state.muted = !engine.state.muted;
      sound.setMuted(engine.state.muted);
      ui.el.btnMute.textContent = engine.state.muted ? "🔇" : "🔊";
      saveState(engine.state);
    }
  });

  // Tap/click on canvas: 1) pop Gold Bonus Crates, 2) call Artillery if ready, 3) fire Support Shot
  canvas.addEventListener("pointerdown", (e) => {
    if (crazySdk.adInProgress) return;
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

  // Auto-save every 5s + handle background-tab return Offline Earnings cleanly
  setInterval(() => { if (!document.hidden) saveState(engine.state); }, 5000);
  window.addEventListener("beforeunload", () => saveState(engine.state));

  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      hiddenAt = Date.now();
      saveState(engine.state);
    } else if (hiddenAt > 0) {
      const awayMs = Date.now() - hiddenAt;
      if (awayMs >= 60000 && ui.el.modalBackdrop.classList.contains("hidden") && !crazySdk.adInProgress) {
        engine.state.lastSavedAt = hiddenAt;
        const info = computeOfflineEarnings(engine.state);
        if (info) ui.openOfflineModal(info);
      }
      hiddenAt = 0;
    }
  });

  window.__TRENCH_GAME__ = { engine, ui, crazySdk };

  let last = performance.now();
  let hudAccum = 0;

  function frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;

    if (!crazySdk.adInProgress) {
      engine.update(dt);
      renderer.render(engine);

      hudAccum += dt;
      if (hudAccum >= 0.1) {
        hudAccum = 0;
        ui.updateHud();
      }
    }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot();
