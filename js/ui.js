// DOM UI manager: HUD, Ability Bar, 6 Tabs, In-Place Dynamic Updates, Badges, Modals & Onboarding

import {
  THEATERS, UNITS, TRENCH_UPGRADES, COMMANDERS, HQ_UPGRADES, DOCTRINE_BRANCHES,
  LOGIN_CALENDAR, ACHIEVEMENTS, MASTERY_STEP, getTheaterForSector
} from "./data.js";
import {
  computeMultipliers, calcBatchCost, calcMaxAffordable, getUnitStats,
  getPassiveBondsPerSec, getPendingMedals, performArmistice,
  isDoctrineUnlocked, getPendingDoctrineStars, performDoctrineReset,
  openSupplyCrate, getUnlockedRosterSlots, getOfficerValue, getShardsForNextLevel,
  ensureDailyOrders, trackDailyProgress, canClaimDailyLogin, claimDailyLogin,
  checkAchievements, saveState, exportSaveString, importSaveString, createInitialState
} from "./state.js";
import { sound } from "./audio.js";
import { crazySdk } from "./crazySdk.js";
import { fmt, fmtInt, fmtTime, getLocalDateKey } from "./utils.js";

export class UIManager {
  constructor(engine) {
    this.engine = engine;
    this.activeTab = "units";
    this.dirtyPanel = true;

    this.cacheEls();
    this.bindStaticEvents();
    this.renderActivePanel();
  }

  cacheEls() {
    this.el = {
      sectorBadge: document.getElementById("theater-sector-badge"),
      bonds: document.getElementById("hud-bonds"),
      bps: document.getElementById("hud-bps"),
      medals: document.getElementById("hud-medals"),
      starsPill: document.getElementById("hud-stars-pill"),
      stars: document.getElementById("hud-stars"),
      boostInd: document.getElementById("btn-boost-indicator"),
      boostTimer: document.getElementById("boost-timer"),
      btnMute: document.getElementById("btn-mute"),
      btnSettings: document.getElementById("btn-settings"),

      intelDps: document.getElementById("intel-dps"),
      intelCrit: document.getElementById("intel-crit"),
      intelHazard: document.getElementById("intel-hazard"),
      intelOfficers: document.getElementById("intel-officers"),
      theaterName: document.getElementById("theater-name"),
      nextGoalPill: document.getElementById("next-goal-pill"),
      sectorLabel: document.getElementById("sector-label"),
      sectorHpFill: document.getElementById("sector-hp-fill"),
      onboardArtPill: document.getElementById("onboard-artillery-pill"),
      bossBanner: document.getElementById("boss-banner"),
      bossName: document.getElementById("boss-name"),
      bossHpText: document.getElementById("boss-hp-text"),
      artilleryHint: document.getElementById("artillery-hint"),
      toastContainer: document.getElementById("toast-container"),

      abWhistle: document.getElementById("ab-whistle"),
      abWhistleSub: document.getElementById("ab-whistle-sub"),
      abWhistleCd: document.getElementById("ab-whistle-cd"),
      abArtillery: document.getElementById("ab-artillery"),
      abArtillerySub: document.getElementById("ab-artillery-sub"),
      abArtilleryCd: document.getElementById("ab-artillery-cd"),
      abSupply: document.getElementById("ab-supply"),
      abSupplySub: document.getElementById("ab-supply-sub"),
      abSupplyCd: document.getElementById("ab-supply-cd"),
      abAdBoost: document.getElementById("ab-ad-boost"),
      abAdBoostSub: document.getElementById("ab-ad-boost-sub"),

      tabBar: document.getElementById("tab-bar"),
      tabContent: document.getElementById("tab-content"),
      panels: {
        units: document.getElementById("panel-units"),
        trench: document.getElementById("panel-trench"),
        officers: document.getElementById("panel-officers"),
        hq: document.getElementById("panel-hq"),
        doctrine: document.getElementById("panel-doctrine"),
        orders: document.getElementById("panel-orders")
      },
      badges: {
        units: document.getElementById("badge-units"),
        trench: document.getElementById("badge-trench"),
        officers: document.getElementById("badge-officers"),
        hq: document.getElementById("badge-hq"),
        doctrine: document.getElementById("badge-doctrine"),
        orders: document.getElementById("badge-orders")
      },

      modalBackdrop: document.getElementById("modal-backdrop"),
      modalTitle: document.getElementById("modal-title"),
      modalBody: document.getElementById("modal-body"),
      modalFooter: document.getElementById("modal-footer"),
      modalClose: document.getElementById("modal-close")
    };
  }

  bindStaticEvents() {
    this.el.tabBar.addEventListener("click", (e) => {
      const btn = e.target.closest(".tab-btn");
      if (!btn) return;
      sound.unlock();
      const tab = btn.dataset.tab;
      if (tab === this.activeTab) return;
      this.activeTab = tab;
      this.el.tabBar.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
      Object.entries(this.el.panels).forEach(([k, p]) => p.classList.toggle("active", k === tab));
      this.renderActivePanel();
    });

    this.el.btnMute.addEventListener("click", () => {
      sound.unlock();
      this.engine.state.muted = !this.engine.state.muted;
      sound.setMuted(this.engine.state.muted);
      this.el.btnMute.textContent = this.engine.state.muted ? "🔇" : "🔊";
      saveState(this.engine.state);
    });

    this.el.theaterName.title = "Open 6-Theater Campaign War Map";
    this.el.theaterName.addEventListener("click", () => this.openCampaignMapModal());
    this.el.btnSettings.addEventListener("click", () => {
      sound.unlock();
      this.openSettingsModal();
    });

    this.el.modalClose.addEventListener("click", () => this.closeModal());
    this.el.modalBackdrop.addEventListener("click", (e) => {
      if (e.target === this.el.modalBackdrop) this.closeModal();
    });

    this.el.abWhistle.addEventListener("click", () => {
      sound.unlock();
      if (this.engine.triggerWhistle()) {
        this.toast("📯 Whistle Charge! Troops surging!");
      }
    });

    this.el.abArtillery.addEventListener("click", () => {
      sound.unlock();
      if (this.engine.state.abilities.artilleryCd > 0) {
        crazySdk.requestRewardedAd("Instant Artillery Strike!", () => {
          this.engine.triggerArtillery(null, true);
          this.toast("💥 Instant Artillery Barrage inbound!");
        });
        return;
      }
      if (this.engine.artilleryTargeting) {
        this.engine.triggerArtillery(null, false);
        this.el.artilleryHint.classList.add("hidden");
      } else {
        this.engine.artilleryTargeting = true;
        this.el.artilleryHint.classList.remove("hidden");
      }
    });

    this.el.abSupply.addEventListener("click", () => {
      sound.unlock();
      if (this.engine.triggerSupplyDrop()) {
        this.toast("🪂 Supply Drop inbound!");
      }
    });

    this.el.abAdBoost.addEventListener("click", () => {
      sound.unlock();
      crazySdk.requestRewardedAd("2x War Bonds for 10 Minutes!", () => {
        const now = Date.now();
        const base = Math.max(now, this.engine.state.boost2xUntil || 0);
        this.engine.state.boost2xUntil = base + 10 * 60 * 1000;
        sound.playVictory();
        this.toast("📺 2x War Bonds active for 10m!");
        saveState(this.engine.state);
      });
    });

    this.el.tabContent.addEventListener("click", (e) => {
      sound.unlock();
      const target = e.target.closest("button, .roster-slot");
      if (!target) return;
      this.handlePanelClick(target);
    });
  }

  handlePanelClick(btn) {
    const s = this.engine.state;
    const mults = computeMultipliers(s);

    if (btn.dataset.qty) {
      s.buyQty = btn.dataset.qty === "max" ? "max" : Number(btn.dataset.qty);
      this.renderActivePanel();
      return;
    }

    if (btn.dataset.buyUnit) {
      const def = UNITS.find(u => u.id === btn.dataset.buyUnit);
      if (!def) return;
      const curLv = s.units[def.id] || 0;
      const { count, cost } = this.getBatch(def.baseCost, def.costGrowth, curLv, s.bonds, mults.costDiscount);
      if (count > 0 && s.bonds >= cost) {
        s.bonds -= cost;
        const newLv = curLv + count;
        s.units[def.id] = newLv;
        s.onboarding.boughtFirstUpgrade = true;
        trackDailyProgress(s, "upgrades", count);
        if (Math.floor(newLv / MASTERY_STEP) > Math.floor(curLv / MASTERY_STEP)) {
          sound.playMasteryChime();
          this.toast(`★ ${def.name} Mastery Lv ${Math.floor(newLv / MASTERY_STEP) * MASTERY_STEP}!`);
        } else {
          sound.playUpgrade();
        }
        if (curLv === 0) {
          this.engine.spawnAlly(def, 0);
          this.toast(`Unlocked ${def.name}!`);
        }
        checkAchievements(s);
        this.markDirty();
      }
      return;
    }

    // Quick Buy All Affordable Units (post-Armistice ergonomics!)
    if (btn.dataset.action === "buy-all-units") {
      let totalBought = 0;
      let hitMastery = false;
      for (let pass = 0; pass < 3; pass++) {
        let any = false;
        for (const u of UNITS) {
          const curLv = s.units[u.id] || 0;
          const res = calcMaxAffordable(u.baseCost, u.costGrowth, curLv, s.bonds, mults.costDiscount);
          if (res.count > 0 && s.bonds >= res.cost) {
            s.bonds -= res.cost;
            const newLv = curLv + res.count;
            s.units[u.id] = newLv;
            totalBought += res.count;
            any = true;
            if (curLv === 0) this.engine.spawnAlly(u, 0);
            if (Math.floor(newLv / MASTERY_STEP) > Math.floor(curLv / MASTERY_STEP)) hitMastery = true;
          }
        }
        if (!any) break;
      }
      if (totalBought > 0) {
        s.onboarding.boughtFirstUpgrade = true;
        trackDailyProgress(s, "upgrades", totalBought);
        if (hitMastery) sound.playMasteryChime();
        else sound.playUpgrade();
        this.toast(`⚡ Bought +${totalBought} unit levels!`);
        checkAchievements(s);
        this.markDirty();
      }
      return;
    }

    if (btn.dataset.buyTrench) {
      const def = TRENCH_UPGRADES.find(t => t.id === btn.dataset.buyTrench);
      if (!def) return;
      const curLv = s.trench[def.id] || 0;
      if (curLv >= def.maxLevel) return;
      const cost = calcBatchCost(def.baseCost, def.costGrowth, curLv, 1, mults.costDiscount);
      if (s.bonds >= cost) {
        s.bonds -= cost;
        s.trench[def.id] = curLv + 1;
        trackDailyProgress(s, "upgrades", 1);
        sound.playUpgrade();
        this.markDirty();
      }
      return;
    }

    if (btn.dataset.action === "open-crate") {
      const res = openSupplyCrate(s);
      if (res) {
        sound.playCrateReveal(res.officer.rarity);
        if (res.officer.rarity === "epic" || res.officer.rarity === "legendary") {
          crazySdk.happytime();
        }
        this.openCrateModal(res);
        this.markDirty();
      }
      return;
    }

    if (btn.dataset.action === "ad-daily-crate") {
      const today = getLocalDateKey();
      if (s.freeDailyCrateDate === today) return;
      crazySdk.requestRewardedAd("Free Daily Supply Crate!", () => {
        s.freeDailyCrateDate = today;
        s.crates += 1;
        const res = openSupplyCrate(s);
        if (res) {
          sound.playCrateReveal(res.officer.rarity);
          if (res.officer.rarity === "epic" || res.officer.rarity === "legendary") {
            crazySdk.happytime();
          }
          this.openCrateModal(res);
        }
        this.markDirty();
      });
      return;
    }

    if (btn.dataset.equipOfficer) {
      const id = btn.dataset.equipOfficer;
      if (!s.officers[id]) return;
      const idx = s.roster.indexOf(id);
      if (idx !== -1) {
        s.roster[idx] = null;
        sound.playUpgrade();
        this.markDirty();
        return;
      }
      const unlocked = getUnlockedRosterSlots(s);
      let emptyIdx = -1;
      for (let i = 0; i < unlocked; i++) {
        if (!s.roster[i]) { emptyIdx = i; break; }
      }
      if (emptyIdx === -1) emptyIdx = unlocked - 1;
      s.roster[emptyIdx] = id;
      sound.playUpgrade();
      this.markDirty();
      return;
    }

    if (btn.dataset.rosterSlot !== undefined) {
      const slot = Number(btn.dataset.rosterSlot);
      if (s.roster[slot]) {
        s.roster[slot] = null;
        sound.playUpgrade();
        this.markDirty();
      }
      return;
    }

    if (btn.dataset.buyHq) {
      const def = HQ_UPGRADES.find(h => h.id === btn.dataset.buyHq);
      if (!def) return;
      const curLv = s.hq[def.id] || 0;
      if (curLv >= def.maxLevel) return;
      const cost = calcBatchCost(def.baseCost, def.costGrowth, curLv, 1, 1);
      if (s.medals >= cost) {
        s.medals -= cost;
        s.hq[def.id] = curLv + 1;
        sound.playUpgrade();
        this.markDirty();
      }
      return;
    }

    if (btn.dataset.action === "armistice" || btn.dataset.action === "armistice-2x") {
      const pending = getPendingMedals(s);
      if (pending <= 0) return;
      const isDouble = btn.dataset.action === "armistice-2x";
      const doReset = () => {
        const earned = performArmistice(s, isDouble);
        this.engine.resetSector(true);
        sound.playVictory();
        crazySdk.happytime();
        this.toast(`◈ Armistice signed! +${fmtInt(earned)} Command Medals!`);
        this.markDirty();
      };
      if (isDouble) {
        crazySdk.requestRewardedAd(`Double Armistice: +${fmtInt(pending * 2)} Command Medals!`, doReset);
      } else {
        this.openModal(
          "Call Armistice?",
          `<div>Reset your current Sector, War Bonds, Units & Trench Logistics to earn <strong style="color:var(--medal)">+${fmtInt(pending)} Command Medals</strong>?</div><div class="unit-stats">Officers, Command HQ Upgrades, War Doctrines & Achievements are kept permanently.</div>`,
          [
            { label: "Cancel", cls: "", onClick: () => this.closeModal() },
            { label: `Armistice (+${fmtInt(pending)} ◈)`, cls: "medal-btn", onClick: () => { this.closeModal(); doReset(); } },
            { label: `📺 2x Medals (+${fmtInt(pending * 2)} ◈)`, cls: "gold-btn", onClick: () => {
              this.closeModal();
              crazySdk.requestRewardedAd(`Double Armistice: +${fmtInt(pending * 2)} Command Medals!`, () => {
                const earned = performArmistice(s, true);
                this.engine.resetSector(true);
                sound.playVictory();
                crazySdk.happytime();
                this.toast(`◈ 2x Armistice signed! +${fmtInt(earned)} Command Medals!`);
                this.markDirty();
              });
            } }
          ]
        );
      }
      return;
    }

    if (btn.dataset.action === "doctrine-reset") {
      const pending = getPendingDoctrineStars(s);
      if (pending <= 0) return;
      this.openConfirmModal(
        "Adopt New War Doctrine?",
        `Reset Units, Trench & Command HQ upgrades to earn <strong>+${fmtInt(pending)} Doctrine Stars</strong>? Your Officers, Doctrine nodes & Achievements remain permanent.`,
        "Confirm Doctrine Reset",
        () => {
          const earned = performDoctrineReset(s);
          this.engine.resetSector(true);
          sound.playVictory();
          crazySdk.happytime();
          this.toast(`✦ War Doctrine enacted! +${fmtInt(earned)} Doctrine Stars!`);
          this.markDirty();
        }
      );
      return;
    }

    if (btn.dataset.buyDoc) {
      const id = btn.dataset.buyDoc;
      let node = null;
      for (const b of DOCTRINE_BRANCHES) {
        const found = b.nodes.find(n => n.id === id);
        if (found) { node = found; break; }
      }
      if (!node) return;
      const curLv = s.doctrine[node.id] || 0;
      if (curLv >= node.maxLevel) return;
      if (s.stars >= node.cost) {
        s.stars -= node.cost;
        s.doctrine[node.id] = curLv + 1;
        sound.playUpgrade();
        this.markDirty();
      }
      return;
    }

    if (btn.dataset.action === "claim-login") {
      const entry = claimDailyLogin(s);
      if (entry) {
        sound.playVictory();
        this.toast(`📅 Day ${entry.day} Supply Claimed: ${entry.label}!`);
        this.markDirty();
      }
      return;
    }

    if (btn.dataset.claimOrder !== undefined) {
      const idx = Number(btn.dataset.claimOrder);
      const order = s.daily.orders[idx];
      if (!order || order.claimed || order.progress < order.target) return;
      order.claimed = true;
      if (order.reward.crates) s.crates += order.reward.crates;
      if (order.reward.medals) s.medals += order.reward.medals;
      sound.playVictory();
      this.toast(`Order Complete! +${order.reward.crates || 0} Crate, +${order.reward.medals || 0} Medals`);
      saveState(s);
      this.markDirty();
    }
  }

  getBatch(baseCost, growth, curLv, budget, discount) {
    const qty = this.engine.state.buyQty;
    if (qty === "max") {
      const res = calcMaxAffordable(baseCost, growth, curLv, budget, discount);
      return res.count > 0 ? res : { count: 1, cost: calcBatchCost(baseCost, growth, curLv, 1, discount) };
    }
    return { count: qty, cost: calcBatchCost(baseCost, growth, curLv, qty, discount) };
  }

  markDirty() {
    this.dirtyPanel = true;
  }

  toast(msg) {
    const div = document.createElement("div");
    div.className = "toast";
    div.textContent = msg;
    this.el.toastContainer.appendChild(div);
    setTimeout(() => div.remove(), 2850);
  }

  updateHud() {
    const s = this.engine.state;
    const mults = computeMultipliers(s);
    const { theater, endless, modifier } = getTheaterForSector(s.sector);

    this.el.sectorBadge.textContent = endless ? `END • S${s.sector}` : `${theater.shortName} • S${s.sector}`;
    this.el.bonds.textContent = fmt(s.bonds);
    this.el.bps.textContent = `+${fmt(getPassiveBondsPerSec(s, mults))}/s`;
    this.el.medals.textContent = fmtInt(s.medals);

    if (isDoctrineUnlocked(s) || s.stars > 0) {
      this.el.starsPill.classList.remove("hidden");
      this.el.stars.textContent = fmtInt(s.stars);
    }

    const boostRem = Math.max(0, (s.boost2xUntil - Date.now()) / 1000);
    if (boostRem > 0) {
      this.el.boostInd.classList.remove("hidden");
      this.el.boostTimer.textContent = fmtTime(boostRem);
      this.el.abAdBoostSub.textContent = fmtTime(boostRem);
    } else {
      this.el.boostInd.classList.add("hidden");
      this.el.abAdBoostSub.textContent = "10m AD";
    }

    this.el.btnMute.textContent = s.muted ? "🔇" : "🔊";

    if (this.el.intelDps) {
      this.el.intelDps.textContent = fmt(this.engine.getTotalArmyDps()) + "/s";
      this.el.intelCrit.textContent = Math.round(mults.critChance * 100) + "% (x" + mults.critMult.toFixed(1) + ")";
      this.el.intelHazard.textContent = theater.hazard;
      const eq = s.roster.filter(Boolean).map(id => COMMANDERS.find(c => c.id === id)?.icon || "").join(" ");
      this.el.intelOfficers.textContent = eq || "None";
    }
    this.el.theaterName.textContent = "🗺 " + (endless
      ? `Endless: ${theater.name} (${modifier.name})`
      : theater.name);
    if (this.el.nextGoalPill) {
      const pendingM = getPendingMedals(s);
      if (s.sector < 5) {
        this.el.nextGoalPill.textContent = `🎯 Next: Boss Crate & Armistice (S5)`;
      } else if (s.stats.armistices === 0 && pendingM > 0) {
        this.el.nextGoalPill.textContent = `◈ Armistice Ready! (+${fmtInt(pendingM)} Medals)`;
      } else if (s.sector <= 30 && !isDoctrineUnlocked(s)) {
        const nextBoss = Math.ceil(s.sector / 5) * 5;
        this.el.nextGoalPill.textContent = s.sector % 5 === 0
          ? `☠ Boss Fight! War Doctrine at S31`
          : `🎯 Boss S${nextBoss} • Doctrine at S31`;
      } else if (s.sector <= 90) {
        const nextTheaterSec = Math.ceil(s.sector / 15) * 15 + 1;
        this.el.nextGoalPill.textContent = nextTheaterSec <= 90
          ? `🎯 Next Theater in ${nextTheaterSec - s.sector} Sectors`
          : `🏆 Campaign Finale at Sector 90`;
      } else {
        this.el.nextGoalPill.textContent = `∞ Endless Record: Sector ${s.highestSector}`;
      }
    }
    this.el.sectorLabel.textContent = endless
      ? `Endless Sector ${s.sector}`
      : `Sector ${s.sector} / 90`;

    const bunker = this.engine.bunker;
    if (bunker) {
      const pct = Math.max(0, Math.min(100, (bunker.hp / bunker.maxHp) * 100));
      this.el.sectorHpFill.style.width = `${pct.toFixed(1)}%`;
      if (bunker.isBoss) {
        this.el.bossBanner.classList.remove("hidden");
        this.el.bossName.textContent = theater.bossName.toUpperCase();
        this.el.bossHpText.textContent = `${fmt(bunker.hp)} / ${fmt(bunker.maxHp)}`;
      } else {
        this.el.bossBanner.classList.add("hidden");
      }
    }

    // First-60s Artillery onboarding pill (hides once fired or on boss banner)
    const showArtOnboard = !s.onboarding.firedFirstArtillery && s.abilities.artilleryCd <= 0 && !bunker?.isBoss && !this.engine.artilleryTargeting;
    this.el.onboardArtPill.classList.toggle("hidden", !showArtOnboard);

    const ab = s.abilities;
    if (ab.whistleActive > 0) {
      this.el.abWhistle.classList.add("active-buff");
      this.el.abWhistleSub.textContent = `ACTIVE ${Math.ceil(ab.whistleActive)}s`;
      this.el.abWhistle.disabled = true;
      this.el.abWhistleCd.style.width = "0%";
    } else if (ab.whistleCd > 0) {
      this.el.abWhistle.classList.remove("active-buff");
      this.el.abWhistleSub.textContent = fmtTime(ab.whistleCd);
      this.el.abWhistle.disabled = true;
      this.el.abWhistleCd.style.width = `${Math.min(100, (ab.whistleCd / 35) * 100)}%`;
    } else {
      this.el.abWhistle.classList.remove("active-buff");
      this.el.abWhistleSub.textContent = "READY";
      this.el.abWhistle.disabled = false;
      this.el.abWhistleCd.style.width = "0%";
    }

    const bossStalled = this.engine.bunker?.isBoss && this.engine.bossStallSec >= 25;
    this.el.abArtillery.classList.toggle("targeting", this.engine.artilleryTargeting);
    this.el.abArtillery.classList.toggle("pulse-onboard", !!bossStalled && ab.artilleryCd > 0);
    this.el.abAdBoost.classList.toggle("pulse-onboard", !!bossStalled && boostRem <= 0);
    if (ab.artilleryCd > 0) {
      this.el.abArtillerySub.textContent = `${fmtTime(ab.artilleryCd)} • AD`;
      this.el.abArtilleryCd.style.width = `${Math.min(100, (ab.artilleryCd / 28) * 100)}%`;
      this.el.artilleryHint.classList.add("hidden");
    } else {
      this.el.abArtillerySub.textContent = this.engine.artilleryTargeting ? "TAP FIELD" : "READY";
      this.el.abArtilleryCd.style.width = "0%";
    }

    if (ab.supplyCd > 0) {
      this.el.abSupplySub.textContent = fmtTime(ab.supplyCd);
      this.el.abSupply.disabled = true;
      this.el.abSupplyCd.style.width = `${Math.min(100, (ab.supplyCd / 40) * 100)}%`;
    } else {
      this.el.abSupplySub.textContent = "READY";
      this.el.abSupply.disabled = false;
      this.el.abSupplyCd.style.width = "0%";
    }

    this.updateBadges(mults);

    // Full rebuild ONLY when dirty; otherwise update buttons/bars in-place (zero dropped taps!)
    if (this.dirtyPanel) {
      this.dirtyPanel = false;
      this.renderActivePanel();
    } else {
      this.updateDynamicPanelState(mults);
    }
  }

  updateDynamicPanelState(mults) {
    const s = this.engine.state;
    if (this.activeTab === "units") {
      for (const u of UNITS) {
        const lv = s.units[u.id] || 0;
        const btn = this.el.panels.units.querySelector(`[data-buy-unit="${u.id}"]`);
        if (btn) {
          const batch = this.getBatch(u.baseCost, u.costGrowth, lv, s.bonds, mults.costDiscount);
          const canAfford = s.bonds >= batch.cost;
          btn.disabled = !canAfford;
          if (u.id === "rifleman") {
            btn.classList.toggle("pulse-onboard", !s.onboarding.boughtFirstUpgrade && canAfford);
          }
          const lbl = btn.querySelector(".buy-label");
          const cst = btn.querySelector(".buy-cost");
          if (lbl) lbl.textContent = lv === 0 ? "UNLOCK" : `+${batch.count} LV`;
          if (cst) cst.textContent = `★ ${fmt(batch.cost)}`;
        }
        const spBar = this.el.panels.units.querySelector(`[data-spawn-bar="${u.id}"]`);
        if (spBar && lv > 0) {
          const stats = getUnitStats(u, lv, mults, s);
          const pct = Math.min(100, ((this.engine.spawnTimers[u.id] || 0) / stats.spawnTime) * 100);
          spBar.style.width = `${pct.toFixed(0)}%`;
        }
      }
    } else if (this.activeTab === "trench") {
      for (const t of TRENCH_UPGRADES) {
        const lv = s.trench[t.id] || 0;
        const btn = this.el.panels.trench.querySelector(`[data-buy-trench="${t.id}"]`);
        if (btn && lv < t.maxLevel) {
          const cost = calcBatchCost(t.baseCost, t.costGrowth, lv, 1, mults.costDiscount);
          btn.disabled = s.bonds < cost;
        }
      }
    } else if (this.activeTab === "orders") {
      s.daily.orders.forEach((o, idx) => {
        const btn = this.el.panels.orders.querySelector(`[data-claim-order="${idx}"]`);
        const bar = this.el.panels.orders.querySelector(`[data-order-bar="${idx}"]`);
        if (bar) bar.style.width = `${Math.min(100, (o.progress / o.target) * 100).toFixed(0)}%`;
        if (btn && !o.claimed) {
          const ready = o.progress >= o.target;
          btn.disabled = !ready;
          btn.classList.toggle("gold-btn", ready);
          const lbl = btn.querySelector(".buy-label");
          if (lbl) lbl.textContent = ready ? "CLAIM" : "ACTIVE";
        }
      });
    }
  }

  updateBadges(mults) {
    const s = this.engine.state;
    const canBuyUnit = UNITS.some(u => s.bonds >= calcBatchCost(u.baseCost, u.costGrowth, s.units[u.id] || 0, 1, mults.costDiscount));
    const canBuyTrench = TRENCH_UPGRADES.some(t => (s.trench[t.id] || 0) < t.maxLevel && s.bonds >= calcBatchCost(t.baseCost, t.costGrowth, s.trench[t.id] || 0, 1, mults.costDiscount));
    const unlockedSlots = getUnlockedRosterSlots(s);
    const ownedIds = Object.keys(s.officers || {});
    const hasEmptySlot = s.roster.slice(0, unlockedSlots).some(id => !id);
    const hasUnequippedOfficer = ownedIds.some(id => !s.roster.includes(id));
    const hasOfficerAction = s.crates > 0 || s.freeDailyCrateDate !== getLocalDateKey() || (hasEmptySlot && hasUnequippedOfficer);
    const hasHqAction = getPendingMedals(s) > 0 || HQ_UPGRADES.some(h => (s.hq[h.id] || 0) < h.maxLevel && s.medals >= calcBatchCost(h.baseCost, h.costGrowth, s.hq[h.id] || 0, 1, 1));
    const hasDocAction = isDoctrineUnlocked(s) && (getPendingDoctrineStars(s) > 0 || DOCTRINE_BRANCHES.some(b => b.nodes.some(n => (s.doctrine[n.id] || 0) < n.maxLevel && s.stars >= n.cost)));
    const todayKey = getLocalDateKey();
    const rolledOver = ensureDailyOrders(s);
    if (rolledOver || (this._lastDateKey && this._lastDateKey !== todayKey)) {
      this._lastDateKey = todayKey;
      this.markDirty();
    } else if (!this._lastDateKey) {
      this._lastDateKey = todayKey;
    }
    const hasOrderAction = canClaimDailyLogin(s) || s.daily.orders.some(o => !o.claimed && o.progress >= o.target);

    this.el.badges.units.classList.toggle("hidden", !canBuyUnit);
    this.el.badges.trench.classList.toggle("hidden", !canBuyTrench);
    this.el.badges.officers.classList.toggle("hidden", !hasOfficerAction);
    this.el.badges.hq.classList.toggle("hidden", !hasHqAction);
    this.el.badges.doctrine.classList.toggle("hidden", !hasDocAction);
    this.el.badges.orders.classList.toggle("hidden", !hasOrderAction);
  }

  renderActivePanel() {
    if (this.activeTab === "units") this.renderUnits();
    else if (this.activeTab === "trench") this.renderTrench();
    else if (this.activeTab === "officers") this.renderOfficers();
    else if (this.activeTab === "hq") this.renderHq();
    else if (this.activeTab === "doctrine") this.renderDoctrine();
    else if (this.activeTab === "orders") this.renderOrders();
  }

  renderUnits() {
    const s = this.engine.state;
    const mults = computeMultipliers(s);
    const qtys = [1, 10, 25, "max"];

    let html = `
      <div class="panel-toolbar">
        <span class="toolbar-label">Units • Mastery / 25 Lv</span>
        <div class="qty-group">
          ${qtys.map(q => `<button class="qty-btn ${s.buyQty === q ? "active" : ""}" data-qty="${q}">${q === "max" ? "MAX" : "x" + q}</button>`).join("")}
          <button class="qty-btn buy-all-btn" data-action="buy-all-units" title="Buy all affordable unit levels">ALL</button>
        </div>
      </div>
    `;

    let totalArmyDps = 0;
    for (const u of UNITS) {
      const lv = s.units[u.id] || 0;
      if (lv > 0) totalArmyDps += getUnitStats(u, lv, mults, s).dps;
    }

    for (const u of UNITS) {
      const lv = s.units[u.id] || 0;
      const stats = getUnitStats(u, Math.max(1, lv), mults, s);
      const dpsShare = lv > 0 && totalArmyDps > 0 ? Math.max(1, Math.round((stats.dps / totalArmyDps) * 100)) : 0;
      const batch = this.getBatch(u.baseCost, u.costGrowth, lv, s.bonds, mults.costDiscount);
      const canAfford = s.bonds >= batch.cost;
      const nextMilestone = (Math.floor(lv / MASTERY_STEP) + 1) * MASTERY_STEP;
      const prevMilestone = Math.floor(lv / MASTERY_STEP) * MASTERY_STEP;
      const mPct = lv === 0 ? 0 : ((lv - prevMilestone) / MASTERY_STEP) * 100;
      const spawnPct = lv > 0 ? Math.min(100, ((this.engine.spawnTimers[u.id] || 0) / stats.spawnTime) * 100) : 0;
      const pulseCls = u.id === "rifleman" && !s.onboarding.boughtFirstUpgrade && canAfford ? "pulse-onboard" : "";

      html += `
        <div class="card">
          <div class="card-row">
            <div class="unit-left">
              <div class="unit-avatar">${u.icon}</div>
              <div class="unit-meta">
                <div class="unit-title-row">
                  <span class="unit-name">${u.name}</span>
                  <span class="unit-lvl">${lv > 0 ? "Lv " + lv : "LOCKED"}</span>
                </div>
                <div class="unit-stats">
                  ${lv > 0
                    ? `DPS ${fmt(stats.dps)} (${dpsShare}%) • HP ${fmt(stats.hp)} • ${stats.spawnTime.toFixed(1)}s`
                    : `${u.role}`}
                </div>
              </div>
            </div>
            <button class="buy-btn ${pulseCls}" data-buy-unit="${u.id}" ${canAfford ? "" : "disabled"}>
              <span class="buy-label">${lv === 0 ? "UNLOCK" : "+" + batch.count + " LV"}</span>
              <span class="buy-cost">★ ${fmt(batch.cost)}</span>
            </button>
          </div>
          ${lv > 0 ? `
            <div class="milestone-row">
              <span>Mastery x${fmtInt(stats.mastery)} → Lv ${nextMilestone}</span>
              <div class="bar-track"><div class="bar-fill gold-fill" style="width:${mPct.toFixed(0)}%"></div></div>
              <div class="bar-track" style="max-width:56px" title="Next Spawn"><div class="bar-fill green-fill" data-spawn-bar="${u.id}" style="width:${spawnPct.toFixed(0)}%"></div></div>
            </div>
          ` : ""}
        </div>
      `;
    }

    this.el.panels.units.innerHTML = html;
  }

  renderTrench() {
    const s = this.engine.state;
    const mults = computeMultipliers(s);
    let html = `<div class="panel-toolbar"><span class="toolbar-label">Home Trench Logistics & Defenses</span></div>`;

    for (const t of TRENCH_UPGRADES) {
      const lv = s.trench[t.id] || 0;
      const maxed = lv >= t.maxLevel;
      const cost = maxed ? 0 : calcBatchCost(t.baseCost, t.costGrowth, lv, 1, mults.costDiscount);
      const canAfford = !maxed && s.bonds >= cost;

      html += `
        <div class="card">
          <div class="card-row">
            <div class="unit-left">
              <div class="unit-avatar">${t.icon}</div>
              <div class="unit-meta">
                <div class="unit-title-row">
                  <span class="unit-name">${t.name}</span>
                  <span class="unit-lvl">Lv ${lv}/${t.maxLevel}</span>
                </div>
                <div class="unit-stats">${t.desc}</div>
                <div class="unit-stats" style="color:#4ade80">${t.effectText(lv, mults)}</div>
              </div>
            </div>
            <button class="buy-btn" data-buy-trench="${t.id}" ${canAfford ? "" : "disabled"}>
              <span class="buy-label">${maxed ? "MAXED" : lv === 0 ? "BUILD" : "UPGRADE"}</span>
              ${maxed ? "" : `<span class="buy-cost">★ ${fmt(cost)}</span>`}
            </button>
          </div>
        </div>
      `;
    }
    this.el.panels.trench.innerHTML = html;
  }

  renderOfficers() {
    const s = this.engine.state;
    const unlockedSlots = getUnlockedRosterSlots(s);
    const slotReq = ["Start", "Sector 5", "Sector 15", "Sector 30"];
    const dailyAdReady = s.freeDailyCrateDate !== getLocalDateKey();

    let html = `
      <div class="card">
        <div class="card-row" style="flex-wrap:wrap">
          <div style="min-width:140px;flex:1">
            <div class="unit-name">🎁 Supply Crates: <span style="color:var(--gold)">${s.crates}</span></div>
            <div class="unit-stats">From Boss Bunkers, Daily Orders & Login Calendar</div>
          </div>
          <div style="display:flex;gap:6px">
            <button class="buy-btn gold-btn" data-action="open-crate" ${s.crates > 0 ? "" : "disabled"}>
              <span class="buy-label">OPEN CRATE</span>
              <span class="buy-cost">${s.crates} Ready</span>
            </button>
            <button class="buy-btn gold-btn" data-action="ad-daily-crate" ${dailyAdReady ? "" : "disabled"}>
              <span class="buy-label">📺 FREE CRATE</span>
              <span class="buy-cost">${dailyAdReady ? "Daily AD" : "Claimed"}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="panel-toolbar"><span class="toolbar-label">Active HQ Roster (${unlockedSlots}/4 Slots) — Tap to Unequip</span></div>
      <div class="roster-grid">
        ${[0, 1, 2, 3].map(i => {
          if (i >= unlockedSlots) {
            return `<div class="roster-slot locked"><span>🔒</span><span>${slotReq[i]}</span></div>`;
          }
          const oid = s.roster[i];
          const def = oid ? COMMANDERS.find(c => c.id === oid) : null;
          if (!def) {
            return `<div class="roster-slot"><span>➕</span><span>Empty Slot</span></div>`;
          }
          const lv = s.officers[oid]?.level || 1;
          return `
            <div class="roster-slot filled" data-roster-slot="${i}">
              <span style="font-size:18px">${def.icon}</span>
              <strong style="font-size:10px">${def.name}</strong>
              <span style="color:var(--brass)">Lv ${lv}</span>
            </div>
          `;
        }).join("")}
      </div>

      <div class="panel-toolbar"><span class="toolbar-label">Commanders & Relics (12 Collectible)</span></div>
      <div class="officers-grid">
        ${COMMANDERS.map(c => {
          const owned = s.officers[c.id];
          const equipped = s.roster.includes(c.id);
          const lv = owned ? owned.level : 0;
          const val = getOfficerValue(c, Math.max(1, lv));
          const needed = owned ? getShardsForNextLevel(owned.level) : 1;
          return `
            <div class="officer-card rarity-${c.rarity} ${owned ? "" : "unowned"}">
              <div class="card-row">
                <span style="font-size:20px">${c.icon}</span>
                <span class="rarity-tag">${c.rarity}</span>
              </div>
              <div class="unit-name" style="font-size:12px">${c.name}</div>
              <div class="unit-stats" style="font-size:10px">${c.desc(val)}</div>
              ${owned ? `
                <div class="unit-stats" style="color:var(--brass)">Lv ${owned.level}/10 ${owned.level < 10 ? `(${owned.shards}/${needed} cards)` : "MAX"}</div>
                <button class="buy-btn ${equipped ? "danger-btn" : ""}" style="min-width:0;min-height:36px;padding:4px" data-equip-officer="${c.id}">
                  <span class="buy-label">${equipped ? "UNEQUIP" : "ASSIGN HQ"}</span>
                </button>
              ` : `<div class="unit-stats">Find in Supply Crates</div>`}
            </div>
          `;
        }).join("")}
      </div>
    `;

    this.el.panels.officers.innerHTML = html;
  }

  renderHq() {
    const s = this.engine.state;
    const pending = getPendingMedals(s);

    let html = `
      <div class="card" style="border-color:var(--medal)">
        <div class="unit-name" style="color:var(--medal)">◈ ARMISTICE (Prestige Layer 1)</div>
        <div class="unit-stats">
          ${s.highestSectorThisRun < 5
            ? `Reach <strong>Sector 5</strong> to call your first Armistice and earn permanent Command Medals. (Current: Sector ${s.sector})`
            : `Sign an Armistice to reset your front line and claim <strong style="color:var(--medal)">+${fmtInt(pending)} Command Medals</strong>.`}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="buy-btn medal-btn" data-action="armistice" ${pending > 0 ? "" : "disabled"}>
            <span class="buy-label">CALL ARMISTICE</span>
            <span class="buy-cost">+${fmtInt(pending)} ◈</span>
          </button>
          <button class="buy-btn gold-btn" data-action="armistice-2x" ${pending > 0 ? "" : "disabled"}>
            <span class="buy-label">📺 2x MEDALS (AD)</span>
            <span class="buy-cost">+${fmtInt(pending * 2)} ◈</span>
          </button>
        </div>
      </div>

      <div class="panel-toolbar"><span class="toolbar-label">Permanent Command HQ Upgrades</span></div>
    `;

    for (const h of HQ_UPGRADES) {
      const lv = s.hq[h.id] || 0;
      const maxed = lv >= h.maxLevel;
      const cost = maxed ? 0 : calcBatchCost(h.baseCost, h.costGrowth, lv, 1, 1);
      const canAfford = !maxed && s.medals >= cost;

      html += `
        <div class="card">
          <div class="card-row">
            <div class="unit-left">
              <div class="unit-avatar">${h.icon}</div>
              <div class="unit-meta">
                <div class="unit-title-row">
                  <span class="unit-name">${h.name}</span>
                  <span class="unit-lvl">Lv ${lv}/${h.maxLevel}</span>
                </div>
                <div class="unit-stats">${h.desc}</div>
              </div>
            </div>
            <button class="buy-btn medal-btn" data-buy-hq="${h.id}" ${canAfford ? "" : "disabled"}>
              <span class="buy-label">${maxed ? "MAXED" : "UPGRADE"}</span>
              ${maxed ? "" : `<span class="buy-cost">◈ ${fmtInt(cost)}</span>`}
            </button>
          </div>
        </div>
      `;
    }

    this.el.panels.hq.innerHTML = html;
  }

  renderDoctrine() {
    const s = this.engine.state;
    const unlocked = isDoctrineUnlocked(s);
    const pending = getPendingDoctrineStars(s);

    if (!unlocked) {
      this.el.panels.doctrine.innerHTML = `
        <div class="card" style="border-color:var(--star)">
          <div class="unit-name" style="color:var(--star)">✦ WAR DOCTRINE (Prestige Layer 2)</div>
          <div class="unit-stats">
            Clear <strong>Theater 2 (Sector 30)</strong> to unlock War Doctrines! Specialize in <strong>Armored Spearhead</strong>, <strong>Artillery Supremacy</strong>, or <strong>Infantry Swarm</strong> with 15 game-changing doctrine nodes.
          </div>
          <div class="milestone-row">
            <span>Progress: Sector ${s.highestSector} / 31</span>
            <div class="bar-track"><div class="bar-fill purple-fill" style="width:${Math.min(100, (s.highestSector / 31) * 100).toFixed(0)}%"></div></div>
          </div>
        </div>
      `;
      return;
    }

    let html = `
      <div class="card" style="border-color:var(--star)">
        <div class="card-row">
          <div>
            <div class="unit-name" style="color:var(--star)">✦ WAR DOCTRINE — ${fmtInt(s.stars)} Stars Available</div>
            <div class="unit-stats">Reset HQ & front line past Sector 30 for permanent Doctrine Stars.</div>
          </div>
          <button class="buy-btn star-btn" data-action="doctrine-reset" ${pending > 0 ? "" : "disabled"}>
            <span class="buy-label">ENACT DOCTRINE</span>
            <span class="buy-cost">+${fmtInt(pending)} ✦</span>
          </button>
        </div>
      </div>

      <div class="doctrine-branches">
        ${DOCTRINE_BRANCHES.map(b => `
          <div class="doctrine-col">
            <div class="doctrine-head">${b.icon} ${b.name}</div>
            ${b.nodes.map(n => {
              const lv = s.doctrine[n.id] || 0;
              const maxed = lv >= n.maxLevel;
              const canBuy = !maxed && s.stars >= n.cost;
              return `
                <div class="doc-node ${maxed ? "maxed" : ""}">
                  <div class="card-row">
                    <strong style="font-size:11px">${n.name}</strong>
                    <span class="unit-lvl">${lv}/${n.maxLevel}</span>
                  </div>
                  <div class="unit-stats" style="font-size:10px">${n.desc}</div>
                  <button class="buy-btn star-btn" style="min-width:0;min-height:36px;padding:4px" data-buy-doc="${n.id}" ${canBuy ? "" : "disabled"}>
                    <span class="buy-label">${maxed ? "MASTERED" : `UNLOCK (${n.cost} ✦)`}</span>
                  </button>
                </div>
              `;
            }).join("")}
          </div>
        `).join("")}
      </div>
    `;

    this.el.panels.doctrine.innerHTML = html;
  }

  renderOrders() {
    const s = this.engine.state;
    ensureDailyOrders(s);
    const canClaimLogin = canClaimDailyLogin(s);
    const currentDayIdx = s.login.streakDay % 7;
    const doneAch = ACHIEVEMENTS.filter(a => s.achievements[a.id]).length;

    let html = `
      <div class="card">
        <div class="card-row">
          <div>
            <div class="unit-name">📅 7-Day Supply Calendar</div>
            <div class="unit-stats">Total check-ins: ${s.login.totalClaimed}</div>
          </div>
          <button class="buy-btn gold-btn" data-action="claim-login" ${canClaimLogin ? "" : "disabled"}>
            <span class="buy-label">${canClaimLogin ? "CLAIM TODAY" : "CLAIMED"}</span>
          </button>
        </div>
        <div class="calendar-grid">
          ${LOGIN_CALENDAR.map((d, i) => {
            const isToday = i === currentDayIdx && canClaimLogin;
            const isPast = i < currentDayIdx;
            return `
              <div class="cal-day ${isToday ? "today" : isPast ? "claimed" : ""}">
                <strong>D${d.day}</strong>
                <span>${d.label}</span>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      <div class="panel-toolbar"><span class="toolbar-label">Daily Orders (${s.daily.date})</span></div>
      ${s.daily.orders.map((o, idx) => {
        const pct = Math.min(100, (o.progress / o.target) * 100);
        const ready = !o.claimed && o.progress >= o.target;
        return `
          <div class="card">
            <div class="card-row">
              <div style="flex:1">
                <div class="unit-name">${o.title}</div>
                <div class="unit-stats">${o.desc} (${o.progress}/${o.target}) • Reward: ${o.reward.crates} Crate, ${o.reward.medals} ◈</div>
              </div>
              <button class="buy-btn ${ready ? "gold-btn" : ""}" data-claim-order="${idx}" ${ready ? "" : "disabled"}>
                <span class="buy-label">${o.claimed ? "DONE" : ready ? "CLAIM" : "ACTIVE"}</span>
              </button>
            </div>
            <div class="bar-track"><div class="bar-fill green-fill" data-order-bar="${idx}" style="width:${pct.toFixed(0)}%"></div></div>
          </div>
        `;
      }).join("")}

      <div class="panel-toolbar"><span class="toolbar-label">War Medals / Achievements (${doneAch}/${ACHIEVEMENTS.length})</span></div>
      <div class="ach-grid">
        ${ACHIEVEMENTS.map(a => {
          const done = !!s.achievements[a.id];
          return `
            <div class="ach-card ${done ? "done" : ""}">
              <div style="font-weight:800">${done ? "🏅" : "⬜"} ${a.name}</div>
              <div class="unit-stats">${a.desc}</div>
              <div style="color:var(--gold);font-size:10px;font-weight:700">${a.bonus}</div>
            </div>
          `;
        }).join("")}
      </div>
    `;

    this.el.panels.orders.innerHTML = html;
  }

  openModal(title, bodyHtml, footerButtons = []) {
    this.el.modalTitle.textContent = title;
    this.el.modalBody.innerHTML = bodyHtml;
    this.el.modalFooter.innerHTML = "";
    for (const b of footerButtons) {
      const btn = document.createElement("button");
      btn.className = "buy-btn " + (b.cls || "");
      btn.innerHTML = `<span class="buy-label">${b.label}</span>`;
      btn.addEventListener("click", () => { if (btn.disabled) return; btn.disabled = true; b.onClick?.(); });
      this.el.modalFooter.appendChild(btn);
    }
    this.el.modalBackdrop.classList.remove("hidden");
  }

  closeModal() {
    this.el.modalBackdrop.classList.add("hidden");
  }

  openConfirmModal(title, bodyHtml, confirmLabel, onConfirm) {
    this.openModal(title, `<div>${bodyHtml}</div>`, [
      { label: "Cancel", cls: "", onClick: () => this.closeModal() },
      { label: confirmLabel, cls: "gold-btn", onClick: () => { this.closeModal(); onConfirm(); } }
    ]);
  }

  openCrateModal(res) {
    const o = res.officer;
    const statusText = res.isNew
      ? "NEW COMMANDER COMMISSIONED!"
      : res.leveledUp
      ? `LEVEL UP! Now Lv ${res.entry.level}`
      : res.overflowMedals > 0
      ? `MAX LEVEL! Converted to +${res.overflowMedals} Command Medals`
      : `+1 Card (${res.entry.shards}/${getShardsForNextLevel(res.entry.level)} to Lv ${res.entry.level + 1})`;

    this.openModal("Supply Crate Opened", `
      <div class="crate-reveal-hero rarity-${o.rarity}">
        <div class="rarity-tag">${o.rarity} OFFICER</div>
        <div class="crate-reveal-icon">${o.icon}</div>
        <div class="crate-reveal-name">${o.name}</div>
        <div class="unit-stats">${o.title}</div>
        <div style="margin-top:8px;color:var(--gold);font-weight:800">${statusText}</div>
        ${res.autoEquippedSlot ? `<div style="margin-top:4px;color:#60a5fa;font-size:11px;font-weight:800">★ Auto-assigned to HQ Slot #${res.autoEquippedSlot}!</div>` : ""}
        <div style="margin-top:4px;color:#4ade80;font-size:12px">${o.desc(getOfficerValue(o, res.entry.level))}</div>
      </div>
    `, [
      { label: "Awesome!", cls: "gold-btn", onClick: () => this.closeModal() }
    ]);
  }

  openOfflineModal(info) {
    const s = this.engine.state;
    // Stamp immediately so refreshing before/after clicking Collect can never double-claim
    s.lastSavedAt = Date.now();
    saveState(s);
    let claimed = false;
    this.openModal("Welcome Back, Commander!", `
      <div>Your trenches held the line while you were away for <strong>${fmtTime(info.elapsedSec)}</strong>${info.capped ? ` (capped at ${info.capHours}h)` : ""}.</div>
      <div class="crate-reveal-hero">
        <div class="unit-stats">OFFLINE WAR BONDS EARNED</div>
        <div class="crate-reveal-name" style="color:var(--gold)">★ ${fmt(info.earned)}</div>
      </div>
    `, [
      {
        label: `Collect ★ ${fmt(info.earned)}`,
        cls: "",
        onClick: () => {
          if (claimed) return;
          claimed = true;
          s.bonds += info.earned;
          s.totalBondsEarned += info.earned;
          sound.playBond();
          saveState(s);
          this.closeModal();
          this.markDirty();
        }
      },
      {
        label: `📺 2x Collect (★ ${fmt(info.earned * 2)})`,
        cls: "gold-btn",
        onClick: () => {
          if (claimed) return;
          claimed = true;
          this.closeModal();
          crazySdk.requestRewardedAd("Double Offline War Bonds!", () => {
            s.bonds += info.earned * 2;
            s.totalBondsEarned += info.earned * 2;
            sound.playVictory();
            this.toast(`★ Collected ${fmt(info.earned * 2)} Offline Bonds!`);
            saveState(s);
            this.markDirty();
          });
        }
      }
    ]);
  }

  openCampaignMapModal() {
    const s = this.engine.state;
    const cards = THEATERS.map((th, idx) => {
      const startSec = idx * 15 + 1;
      const endSec = (idx + 1) * 15;
      const liberated = s.highestSector > endSec || !!s.theatersCleared?.[endSec];
      const active = s.sector >= startSec && s.sector <= endSec;
      const statusBadge = liberated
        ? '<span class="map-badge map-done">LIBERATED ✓</span>'
        : active
        ? `<span class="map-badge map-active">ACTIVE FRONT (S${s.sector})</span>`
        : `<span class="map-badge map-locked">LOCKED • ${Math.max(0, startSec - s.highestSector)} SECTORS AWAY</span>`;
      return `
        <div class="map-card ${active ? "map-card-active" : liberated ? "map-card-done" : "map-card-locked"}" style="border-left:4px solid ${th.palette.groundTop}">
          <div class="map-card-top">
            <div><strong>T${idx + 1}: ${th.name}</strong> <span class="unit-stats">(S${startSec}–S${endSec})</span></div>
            ${statusBadge}
          </div>
          <div class="unit-stats">Hazard: ${th.hazard} • Boss: <strong>${th.bossName}</strong></div>
        </div>
      `;
    }).join("");

    const endlessUnlocked = s.highestSector > 90;
    const endlessCard = `
      <div class="map-card ${s.sector > 90 ? "map-card-active" : endlessUnlocked ? "map-card-done" : "map-card-locked"}" style="border-left:4px solid #a855f7">
        <div class="map-card-top">
          <div><strong>∞ Endless Front</strong> <span class="unit-stats">(Sector 91+)</span></div>
          ${s.sector > 90 ? `<span class="map-badge map-active">ACTIVE (S${s.sector})</span>` : endlessUnlocked ? '<span class="map-badge map-done">UNLOCKED ✓</span>' : `<span class="map-badge map-locked">CLEAR S90 TO UNLOCK</span>`}
        </div>
        <div class="unit-stats">Rotating modifiers every 15 sectors • Infinite Prestige & Leaderboard push</div>
      </div>
    `;

    this.openModal("🗺 6-Theater Campaign War Map", `
      <div class="campaign-map-list">${cards}${endlessCard}</div>
    `, [
      { label: "Back to Frontline", cls: "gold-btn", onClick: () => this.closeModal() }
    ]);
  }

  openSettingsModal() {
    const s = this.engine.state;
    const exported = exportSaveString(s);
    this.openModal("Command Settings & War Record", `
      <div class="dossier-grid">
        <div class="dossier-cell"><span>Playtime</span><strong>${fmtTime(s.stats.playTimeSec)}</strong></div>
        <div class="dossier-cell"><span>Highest Sector</span><strong>S${s.highestSector}</strong></div>
        <div class="dossier-cell"><span>Enemies Defeated</span><strong>${fmtInt(s.stats.totalKills)}</strong></div>
        <div class="dossier-cell"><span>Bosses Destroyed</span><strong>${fmtInt(s.stats.bossesKilled)}</strong></div>
        <div class="dossier-cell"><span>Artillery Shells</span><strong>${fmtInt(s.stats.artilleryShells || 0)}</strong></div>
        <div class="dossier-cell"><span>Crates Opened</span><strong>${fmtInt(s.stats.cratesOpened)}</strong></div>
        <div class="dossier-cell"><span>Armistices</span><strong>${fmtInt(s.stats.armistices)}</strong></div>
        <div class="dossier-cell"><span>War Doctrines</span><strong>${fmtInt(s.stats.doctrineResets)}</strong></div>
        <div class="dossier-cell"><span>Lifetime Bonds</span><strong>★ ${fmt(s.totalBondsEarned)}</strong></div>
      </div>
      <div>
        <div class="toolbar-label" style="margin-bottom:4px">Export / Import Save String</div>
        <textarea id="save-io-box" class="save-textarea">${exported}</textarea>
      </div>
    `, [
      {
        label: "Save Now",
        cls: "",
        onClick: () => {
          saveState(s);
          this.toast("💾 Progress saved!");
        }
      },
      {
        label: "Copy Save",
        cls: "medal-btn",
        onClick: () => {
          const box = document.getElementById("save-io-box");
          if (box) {
            box.select();
            navigator.clipboard?.writeText(box.value).catch(() => {});
            this.toast("📋 Save copied!");
          }
        }
      },
      {
        label: "Import Save",
        cls: "gold-btn",
        onClick: () => {
          const box = document.getElementById("save-io-box");
          if (!box) return;
          try {
            const loaded = importSaveString(box.value);
            this.engine.setState(loaded);
            saveState(loaded);
            this.closeModal();
            this.toast("✅ Save imported!");
            this.markDirty();
          } catch {
            this.toast("❌ Invalid save string");
          }
        }
      },
      {
        label: "Hard Reset",
        cls: "danger-btn",
        onClick: () => {
          this.openConfirmModal(
            "Hard Reset All Progress?",
            "This permanently erases your entire save including Medals, Officers & Doctrines.",
            "Yes, Erase Everything",
            () => {
              const fresh = createInitialState();
              this.engine.setState(fresh);
              saveState(fresh);
              this.toast("Save reset to Sector 1.");
              this.markDirty();
            }
          );
        }
      }
    ]);
  }
}
