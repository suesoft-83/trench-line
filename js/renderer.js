// Crisp DPR-aware pixel-art HTML5 Canvas renderer (Round 2: Full Trench Logistics, Bunker Damage, Theater Enemies, Bonus Crates)

import { getTheaterForSector } from "./data.js";
import { FIELD_W, FIELD_H, GROUND_Y, ALLY_TRENCH_X } from "./combat.js";

export class BattleRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.scale = 1;
    this.weather = [];
    for (let i = 0; i < 48; i++) {
      this.weather.push({
        x: Math.random() * FIELD_W,
        y: Math.random() * FIELD_H,
        spd: 40 + Math.random() * 80,
        size: 1 + Math.floor(Math.random() * 2)
      });
    }
    this.syncResolution();
  }

  syncResolution() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetScale = Math.max(1, Math.min(3, Math.round((rect.width * dpr) / FIELD_W)));
    const targetW = FIELD_W * targetScale;
    const targetH = FIELD_H * targetScale;
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      this.scale = targetScale;
    }
  }

  render(engine) {
    this.syncResolution();
    const ctx = this.ctx;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.imageSmoothingEnabled = false;

    const { theater } = getTheaterForSector(engine.state.sector);
    const pal = theater.palette;
    const t = engine.time;

    ctx.save();
    if (engine.shakeTime > 0) {
      const sx = (Math.random() * 2 - 1) * engine.shakeAmp;
      const sy = (Math.random() * 2 - 1) * engine.shakeAmp;
      ctx.translate(Math.round(sx), Math.round(sy));
    }

    // 1. Sky
    const grad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    grad.addColorStop(0, pal.skyTop);
    grad.addColorStop(1, pal.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FIELD_W, GROUND_Y);

    if (theater.weather === "night") this.drawNightEffects(ctx, t);

    // Clouds / smoke
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 115 + t * (4 + i)) % (FIELD_W + 90)) - 45;
      ctx.fillRect(Math.round(cx), 24 + (i % 3) * 20, 56, 10);
      ctx.fillRect(Math.round(cx) + 10, 18 + (i % 3) * 20, 34, 6);
    }

    // Distant Horizon Artillery Flashes (subtle war atmosphere)
    const flashPhase = Math.sin(t * 2.3) * Math.sin(t * 5.7);
    if (flashPhase > 0.72) {
      const fx = 160 + ((Math.floor(t * 3) * 97) % 210);
      const fy = 124;
      const rad = 22 + (flashPhase - 0.72) * 55;
      const fg = ctx.createRadialGradient(fx, fy, 1, fx, fy, rad);
      fg.addColorStop(0, "rgba(254, 240, 138, 0.32)");
      fg.addColorStop(1, "rgba(251, 146, 60, 0)");
      ctx.fillStyle = fg;
      ctx.fillRect(fx - rad, fy - rad, rad * 2, rad * 2);
    }

    // 2. Parallax Hills & Ruins
    this.drawHills(ctx, pal.hillFar, 134, 26, 0.014, 1.3);
    this.drawHills(ctx, pal.hillNear, 154, 19, 0.022, 3.7);
    this.drawRuins(ctx, pal.hillNear, theater.id, t);

    // 3. Ground & No Man's Land
    ctx.fillStyle = pal.groundTop;
    ctx.fillRect(0, GROUND_Y - 2, FIELD_W, 20);
    ctx.fillStyle = pal.groundDeep;
    ctx.fillRect(0, GROUND_Y + 16, FIELD_W, FIELD_H - GROUND_Y - 16);

    ctx.fillStyle = "rgba(0,0,0,0.22)";
    for (let x = 8; x < FIELD_W; x += 18) {
      ctx.fillRect(x, GROUND_Y + 4 + ((x * 7) % 10), 4, 2);
      ctx.fillRect(x + 7, GROUND_Y + 20 + ((x * 13) % 28), 5, 2);
    }

    // Craters & Burning Craters
    for (const c of engine.craters) {
      ctx.fillStyle = "rgba(0,0,0,0.36)";
      ctx.fillRect(Math.round(c.x - c.r), GROUND_Y + 1, Math.round(c.r * 2), 4);
      ctx.fillStyle = "rgba(0,0,0,0.2)";
      ctx.fillRect(Math.round(c.x - c.r * 0.7), GROUND_Y - 1, Math.round(c.r * 1.4), 2);
    }
    for (const bz of engine.burnZones) {
      const flick = Math.floor(t * 14 + bz.x) % 3;
      ctx.fillStyle = "rgba(249, 115, 22, 0.55)";
      ctx.fillRect(Math.round(bz.x - bz.r * 0.75), GROUND_Y - 4 - flick, Math.round(bz.r * 1.5), 7 + flick);
      ctx.fillStyle = "rgba(253, 224, 71, 0.78)";
      ctx.fillRect(Math.round(bz.x - bz.r * 0.45), GROUND_Y - 3, Math.round(bz.r * 0.9), 4);
    }

    // 4. Allied Home Trench + ALL 6 Logistics Structures
    this.drawAlliedTrench(ctx, pal, engine.state, t, engine.pillboxFlash, engine.hospitalPulse);

    // 5. Enemy Trench / Boss Bunker with 3-Stage Damage
    this.drawEnemyBunker(ctx, pal, engine.bunker, theater, t);

    // 6. Units
    for (const a of engine.allies) this.drawAllyUnit(ctx, a, t, (engine.state.doctrine.arm_2 || 0) > 0);
    for (const e of engine.enemies) this.drawEnemyUnit(ctx, e, theater.id);

    // 7. Parachutes & Clickable Gold Bonus Crates
    for (const c of engine.parachutes) this.drawParachute(ctx, c, t);

    // 7b. Telegraphed Boss Bunker Siege Warning Reticle
    if (engine.bossTelegraph) {
      const tg = engine.bossTelegraph;
      const pct = 1 - tg.timer / tg.maxTimer;
      const rx = Math.round(tg.x);
      ctx.save();
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.55 + Math.sin(t * 24) * 0.35})`;
      ctx.fillStyle = "rgba(239, 68, 68, 0.16)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, GROUND_Y - 2, 26 * (1 - pct * 0.35), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fca5a5";
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.fillText("⚠ INCOMING", rx, GROUND_Y - 28);
      ctx.restore();
    }

    // 8. Projectiles
    for (const p of engine.projectiles) this.drawProjectile(ctx, p);

    // 9. Particles & Shockwaves
    for (const pt of engine.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      if (pt.ring) {
        const rad = pt.maxRadius * (1 - alpha);
        ctx.strokeStyle = pt.color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = alpha;
        ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size || 2, pt.size || 2);
        ctx.globalAlpha = 1;
      }
    }

    // 10. Weather
    this.drawWeather(ctx, theater.weather, t);

    if (engine.state.abilities.whistleActive > 0) {
      ctx.fillStyle = "rgba(74, 222, 128, 0.08)";
      ctx.fillRect(0, 0, FIELD_W, FIELD_H);
    }

    // 11. Floating Numbers
    ctx.textAlign = "center";
    for (const pop of engine.popups) {
      const alpha = Math.min(1, pop.life / (pop.maxLife * 0.45));
      ctx.globalAlpha = alpha;
      ctx.font = pop.big ? "bold 10px monospace" : "bold 9px monospace";
      ctx.fillStyle = "#000";
      ctx.fillText(pop.text, Math.round(pop.x) + 1, Math.round(pop.y) + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, Math.round(pop.x), Math.round(pop.y));
    }
    ctx.globalAlpha = 1;

    // 12. Sector / Theater Banner
    if (engine.sectorBanner) {
      const b = engine.sectorBanner;
      const alpha = Math.min(1, b.life / 0.45, (b.maxLife - b.life) / 0.18 + 0.2);
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = "rgba(12, 16, 11, 0.84)";
      ctx.fillRect(88, 72, 304, 42);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(88, 72, 304, 42);
      ctx.font = "bold 12px monospace";
      ctx.fillStyle = b.color;
      ctx.fillText(b.text, FIELD_W / 2, 90);
      if (b.sub) {
        ctx.font = "bold 9px monospace";
        ctx.fillStyle = "#e8e4d5";
        ctx.fillText(b.sub, FIELD_W / 2, 105);
      }
      ctx.globalAlpha = 1;
    }

    // Breakthrough Overdrive Edge Glow + Bottom Gauge
    const btOn = engine.breakthroughTimer > 0;
    const btPct = btOn ? (engine.breakthroughTimer / 8.0) : (engine.breakthroughCharge / 100);
    if (btOn) {
      const pulse = 0.28 + Math.sin(t * 14) * 0.14;
      ctx.strokeStyle = `rgba(250, 204, 21, ${pulse})`;
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, FIELD_W - 4, FIELD_H - 4);
    }
    ctx.fillStyle = "rgba(10, 13, 9, 0.72)";
    ctx.fillRect(0, FIELD_H - 6, FIELD_W, 6);
    if (btPct > 0) {
      ctx.fillStyle = btOn ? "#fde047" : "#d97706";
      ctx.fillRect(0, FIELD_H - 5, Math.round(FIELD_W * Math.min(1, btPct)), 4);
    }
    if (btOn) {
      ctx.font = "bold 8px monospace";
      ctx.fillStyle = "#fde047";
      ctx.textAlign = "right";
      ctx.fillText(`⚡ BREAKTHROUGH ${engine.breakthroughTimer.toFixed(1)}s`, FIELD_W - 6, FIELD_H - 9);
    }

    ctx.restore();
  }

  drawHills(ctx, color, baseY, amp, freq, phase) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    for (let x = 0; x <= FIELD_W; x += 8) {
      const y = baseY + Math.sin(x * freq + phase) * amp * 0.6 + Math.cos(x * freq * 1.9) * amp * 0.4;
      ctx.lineTo(x, Math.round(y));
    }
    ctx.lineTo(FIELD_W, GROUND_Y);
    ctx.closePath();
    ctx.fill();
  }

  drawRuins(ctx, color, theaterId, t = 0) {
    // Drifting smoke plumes rising from distant horizon ruins
    ctx.fillStyle = "rgba(180, 185, 178, 0.14)";
    const plumes = [145, 295, 370];
    for (let p = 0; p < plumes.length; p++) {
      const baseX = plumes[p];
      for (let i = 0; i < 4; i++) {
        const phase = ((t * 0.45 + p * 0.7 + i * 0.25) % 1);
        const sx = baseX + phase * 18 + Math.sin(t + i) * 2;
        const sy = 158 - phase * 34;
        const sz = 4 + phase * 6;
        ctx.fillRect(Math.round(sx), Math.round(sy), Math.round(sz), Math.round(sz * 0.65));
      }
    }
    ctx.fillStyle = color;
    if (theaterId === "desert_sinai") {
      ctx.fillRect(140, 162, 12, 18);
      ctx.fillRect(320, 158, 18, 22);
    } else {
      const posts = [110, 195, 285, 365];
      for (const px of posts) {
        ctx.fillRect(px, 156, 3, 24);
        ctx.fillRect(px - 4, 161, 5, 2);
        ctx.fillRect(px + 2, 164, 5, 2);
      }
    }
  }

  drawNightEffects(ctx, t) {
    ctx.save();
    for (let i = 0; i < 2; i++) {
      const originX = i === 0 ? 120 : 370;
      const angle = -Math.PI / 2 + Math.sin(t * 0.7 + i * 2.1) * 0.55;
      ctx.fillStyle = "rgba(254, 240, 138, 0.08)";
      ctx.beginPath();
      ctx.moveTo(originX, GROUND_Y);
      ctx.lineTo(originX + Math.cos(angle - 0.09) * 215, GROUND_Y + Math.sin(angle - 0.09) * 215);
      ctx.lineTo(originX + Math.cos(angle + 0.09) * 215, GROUND_Y + Math.sin(angle + 0.09) * 215);
      ctx.closePath();
      ctx.fill();
    }
    // Descending illuminating parachute flares casting soft warm light cones over No Man's Land
    for (let f = 0; f < 2; f++) {
      const prog = ((t * 0.11 + f * 0.52) % 1);
      const fx = (f === 0 ? 185 : 315) + Math.sin(t * 1.4 + f * 2) * 8;
      const fy = 20 + prog * 96;
      // Soft light cone down to ground
      const coneGrad = ctx.createLinearGradient(fx, fy, fx, GROUND_Y);
      coneGrad.addColorStop(0, "rgba(254, 240, 138, 0.24)");
      coneGrad.addColorStop(1, "rgba(254, 240, 138, 0.02)");
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(fx - 3, fy + 2);
      ctx.lineTo(fx - 46, GROUND_Y);
      ctx.lineTo(fx + 46, GROUND_Y);
      ctx.lineTo(fx + 3, fy + 2);
      ctx.closePath();
      ctx.fill();
      // Tiny flare chute + glowing ember
      ctx.fillStyle = "rgba(226, 232, 240, 0.55)";
      ctx.fillRect(Math.round(fx - 3), Math.round(fy - 7), 7, 3);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(Math.round(fx - 1), Math.round(fy), 3, 3);
    }
    ctx.restore();
  }

  drawAlliedTrench(ctx, pal, state, t, pillboxFlash = 0, hospitalPulse = 0) {
    const tr = state.trench;

    // 1. Intel Bunker Radio Mast (background left)
    if ((tr.intel_bunker || 0) > 0) {
      ctx.fillStyle = "#64748b";
      ctx.fillRect(24, GROUND_Y - 52, 2, 42);
      ctx.fillRect(19, GROUND_Y - 44, 12, 2);
      ctx.fillRect(21, GROUND_Y - 36, 8, 2);
      // Blinking beacon
      const blink = Math.floor(t * 3) % 2 === 0;
      ctx.fillStyle = blink ? "#ef4444" : "#7f1d1d";
      ctx.fillRect(23, GROUND_Y - 55, 4, 3);
      if (blink) {
        ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(25, GROUND_Y - 53, 7, -Math.PI * 0.85, -Math.PI * 0.15);
        ctx.stroke();
      }
    }

    // 2. Supply Train Track & Chugging Rail Cart (rear left)
    if ((tr.supply_train || 0) > 0) {
      ctx.fillStyle = "#334155";
      ctx.fillRect(0, GROUND_Y + 6, 46, 2);
      const tx = Math.round(4 + (Math.sin(t * 1.4) * 0.5 + 0.5) * 16);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(tx, GROUND_Y - 3, 18, 8);
      ctx.fillStyle = "#ca8a04";
      ctx.fillRect(tx + 3, GROUND_Y - 6, 10, 3); // gold supply crates on cart
      ctx.fillStyle = "#1c1917";
      ctx.fillRect(tx + 2, GROUND_Y + 4, 4, 3);
      ctx.fillRect(tx + 12, GROUND_Y + 4, 4, 3);
      // Steam puff
      ctx.fillStyle = "rgba(226, 232, 240, 0.45)";
      ctx.fillRect(tx + 1, GROUND_Y - 11 - (Math.floor(t * 6) % 4), 4, 3);
    }

    // Base Wooden Parapet & Sandbags
    ctx.fillStyle = pal.trenchWood;
    ctx.fillRect(0, GROUND_Y - 10, ALLY_TRENCH_X, 26);
    ctx.fillStyle = "#8c7a5b";
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(ALLY_TRENCH_X - 8, GROUND_Y - 15 + i * 4, 13, 3);
    }
    // Allied Flag
    ctx.fillStyle = "#d6d3d1";
    ctx.fillRect(14, GROUND_Y - 36, 2, 26);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(16, GROUND_Y - 36, 13, 8);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(20, GROUND_Y - 33, 5, 2);

    // 3. Field Hospital Tent
    if ((tr.hospital || 0) > 0) {
      ctx.fillStyle = "#e7e5e4";
      ctx.fillRect(2, GROUND_Y - 23, 17, 13);
      ctx.fillStyle = "#d6d3d1";
      ctx.fillRect(4, GROUND_Y - 26, 13, 3);
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(10, GROUND_Y - 20, 2, 7);
      ctx.fillRect(8, GROUND_Y - 18, 6, 2);
      if (hospitalPulse > 0) {
        const rad = (1 - hospitalPulse / 0.55) * 32;
        ctx.strokeStyle = `rgba(74, 222, 128, ${hospitalPulse / 0.55})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(11, GROUND_Y - 16, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 4. Ammo Depot Crates
    if ((tr.ammo_depot || 0) > 0) {
      ctx.fillStyle = "#713f12";
      ctx.fillRect(28, GROUND_Y - 17, 9, 7);
      ctx.fillStyle = "#a16207";
      ctx.fillRect(30, GROUND_Y - 22, 7, 5);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(31, GROUND_Y - 15, 3, 2);
    }

    // 5. Concrete Pillbox Turret
    if ((tr.pillbox || 0) > 0) {
      ctx.fillStyle = "#64748b";
      ctx.fillRect(ALLY_TRENCH_X - 18, GROUND_Y - 25, 22, 15);
      ctx.fillStyle = "#475569";
      ctx.fillRect(ALLY_TRENCH_X - 20, GROUND_Y - 27, 26, 3);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(ALLY_TRENCH_X - 4, GROUND_Y - 20, 8, 4);
      ctx.fillStyle = "#cbd5e1";
      const rec = pillboxFlash > 0 ? 2 : 0;
      ctx.fillRect(ALLY_TRENCH_X + 4 - rec, GROUND_Y - 19, 8, 2);
      if (pillboxFlash > 0) {
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(ALLY_TRENCH_X + 12, GROUND_Y - 21, 5, 5);
        ctx.fillStyle = "#fb923c";
        ctx.fillRect(ALLY_TRENCH_X + 16, GROUND_Y - 20, 3, 3);
      }
    }

    // 6. Barbed Wire Coils
    if ((tr.barbed_wire || 0) > 0) {
      ctx.strokeStyle = "#a8a29e";
      ctx.lineWidth = 1;
      for (let x = ALLY_TRENCH_X + 16; x <= ALLY_TRENCH_X + 64; x += 12) {
        ctx.beginPath();
        ctx.moveTo(x - 4, GROUND_Y + 1);
        ctx.lineTo(x + 4, GROUND_Y - 8);
        ctx.moveTo(x + 4, GROUND_Y + 1);
        ctx.lineTo(x - 4, GROUND_Y - 8);
        ctx.stroke();
      }
    }
  }

  drawEnemyBunker(ctx, pal, bunker, theater, t) {
    if (!bunker) return;
    const bx = bunker.x;
    const isBoss = bunker.isBoss;
    const flash = bunker.hitFlash > 0;
    const rec = Math.round(bunker.recoil || 0);
    const w = isBoss ? 50 : 30;
    const h = isBoss ? 38 : 22;
    const hpRatio = bunker.hp / bunker.maxHp;

    if (!isBoss) {
      ctx.fillStyle = flash ? "#ffffff" : "#4b5563";
      ctx.fillRect(bx - w / 2, GROUND_Y - h + 4, w, h);
      ctx.fillStyle = "#374151";
      ctx.fillRect(bx - w / 2 - 2, GROUND_Y - h + 2, w + 4, 5);
      ctx.fillStyle = "#111827";
      ctx.fillRect(bx - w / 2 + 2, GROUND_Y - h / 2, 10, 4);
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(bx - w / 2 - 6 + rec, GROUND_Y - h / 2 + 1, 8, 2);
    } else {
      const bt = theater.bossType;
      ctx.fillStyle = flash ? "#ffffff" : "#3f2e2e";
      ctx.fillRect(bx - 25, GROUND_Y - 34, 50, 38);
      ctx.fillStyle = "#991b1b";
      ctx.fillRect(bx - 27, GROUND_Y - 36, 54, 5);

      if (bt === "train") {
        ctx.fillStyle = "#1f2937";
        ctx.fillRect(bx - 27, GROUND_Y - 4, 54, 6);
        ctx.fillStyle = "#64748b";
        ctx.fillRect(bx - 12, GROUND_Y - 46, 8, 12);
        ctx.fillStyle = "rgba(226,232,240,0.45)";
        ctx.fillRect(bx - 10 + Math.sin(t * 4) * 3, GROUND_Y - 54, 10, 5);
      } else if (bt === "howitzer" || bt === "siegegun") {
        ctx.fillStyle = "#27272a";
        ctx.fillRect(bx - 40 + rec, GROUND_Y - 38, 28, 6);
        ctx.fillStyle = "#52525b";
        ctx.fillRect(bx - 14, GROUND_Y - 44, 24, 10);
      } else if (bt === "landship") {
        ctx.fillStyle = "#1c1917";
        ctx.fillRect(bx - 29, GROUND_Y - 6, 58, 8);
        ctx.fillStyle = "#92400e";
        ctx.fillRect(bx - 22, GROUND_Y - 30, 44, 24);
      } else if (bt === "citadel") {
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(bx - 18, GROUND_Y - 50, 36, 16);
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(bx - 14, GROUND_Y - 44, 12, 3);
        ctx.fillRect(bx - 22, GROUND_Y - 26, 16, 4);
      } else {
        ctx.fillStyle = "#52525b";
        ctx.fillRect(bx - 14, GROUND_Y - 44, 28, 10);
      }
      ctx.fillStyle = "#111827";
      ctx.fillRect(bx - 38 + rec, GROUND_Y - 24, 18, 4);
    }

    // Progressive Bunker Damage Cracks (< 70% HP) & Flames (< 20% HP)
    if (hpRatio < 0.7 && !flash) {
      ctx.fillStyle = "#111827";
      ctx.fillRect(bx - 6, GROUND_Y - h + 8, 2, 7);
      ctx.fillRect(bx - 4, GROUND_Y - h + 13, 3, 2);
      if (hpRatio < 0.45) {
        ctx.fillRect(bx + 5, GROUND_Y - h + 10, 2, 8);
        ctx.fillRect(bx + 2, GROUND_Y - h + 16, 4, 2);
      }
    }
    if (hpRatio < 0.2) {
      const flick = Math.floor(t * 14) % 2;
      ctx.fillStyle = "#f97316";
      ctx.fillRect(bx - 10, GROUND_Y - h + 4 - flick * 2, 6, 6 + flick * 2);
      ctx.fillStyle = "#fde047";
      ctx.fillRect(bx - 8, GROUND_Y - h + 6, 3, 4);
    }

    // Enemy crimson flag
    ctx.fillStyle = "#9ca3af";
    ctx.fillRect(bx + 10, GROUND_Y - h - 18, 2, 20);
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(bx + 12, GROUND_Y - h - 18, 12, 7);

    // Bunker HP bar
    const pct = Math.max(0, hpRatio);
    const barW = isBoss ? 54 : 40;
    ctx.fillStyle = "#111";
    ctx.fillRect(bx - barW / 2, GROUND_Y - h - 25, barW, 5);
    ctx.fillStyle = isBoss ? "#ef4444" : "#f97316";
    ctx.fillRect(bx - barW / 2 + 1, GROUND_Y - h - 24, Math.round((barW - 2) * pct), 3);
    if (isBoss) {
      ctx.fillStyle = "rgba(24, 20, 12, 0.85)";
      ctx.fillRect(bx - 24, GROUND_Y - h - 38, 48, 11);
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - 24, GROUND_Y - h - 38, 48, 11);
      ctx.font = "bold 7.5px monospace";
      ctx.fillStyle = "#fde047";
      ctx.textAlign = "center";
      ctx.fillText("🎁 CRATE", bx, GROUND_Y - h - 30);
    }
  }

  drawAllyUnit(ctx, a, t, hasTankShield = false) {
    const x = Math.round(a.x - (a.recoil || 0));
    const bob = a.moving && a.kind !== "air" && a.kind !== "armor" ? (Math.sin(a.anim * 2) > 0 ? -1 : 0) : 0;
    const y = Math.round(a.y + bob);
    const flash = a.hitFlash > 0;
    const step = a.moving ? (Math.sin(a.anim) > 0 ? 1 : 0) : 0;

    if (a.kind === "air") {
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(x - 10, GROUND_Y + 2, 20, 3);
      ctx.fillStyle = flash ? "#fff" : "#65a30d";
      ctx.fillRect(x - 15, y - 3, 26, 6);
      ctx.fillStyle = "#a3e635";
      ctx.fillRect(x - 8, y - 8, 15, 3);
      ctx.fillRect(x - 6, y + 3, 13, 2);
      ctx.fillStyle = "#fde047";
      ctx.fillRect(x + 11, y - 4 + (Math.floor(t * 36) % 2), 2, 8);
      if (a.isAce) {
        ctx.fillStyle = "#fde047";
        ctx.font = "bold 8px monospace";
        ctx.textAlign = "center";
        ctx.fillText("★", x, y - 11);
      }
      return;
    }

    if (a.kind === "armor") {
      ctx.fillStyle = flash ? "#fff" : "#365314";
      ctx.fillRect(x - 14, y - 15, 28, 12);
      ctx.fillStyle = "#4d7c0f";
      ctx.fillRect(x - 7, y - 20, 14, 6);
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(x + 7, y - 18, 13, 3);
      ctx.fillStyle = "#1c1917";
      ctx.fillRect(x - 15, y - 4, 30, 5);
      ctx.fillStyle = "#78716c";
      const treadOffset = Math.floor(t * 14) % 4;
      for (let wx = -12; wx <= 10; wx += 5) {
        ctx.fillRect(x + wx + (a.moving ? treadOffset % 2 : 0), y - 3, 2, 2);
      }
      // Armored Spearhead Reactive Shield Dome Aura
      if (hasTankShield) {
        ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y - 6, 28 + Math.sin(t * 5) * 1.5, Math.PI, 0);
        ctx.stroke();
      }
    } else {
      // Sharper, slightly taller ~17px pixel infantry with backpack & Brodie helmet
      const bodyColor =
        a.id === "stormtrooper" ? "#334155" :
        a.id === "flamer" ? "#b45309" :
        a.id === "mortar" ? "#3f6212" :
        a.id === "mg" ? "#4d7c0f" :
        a.id === "raider" ? "#713f12" : "#576838";

      // Legs
      ctx.fillStyle = "#292524";
      ctx.fillRect(x - 2, y - 5, 2, 5 + step);
      ctx.fillRect(x + 1, y - 5, 2, 5 - step);
      // Backpack
      ctx.fillStyle = "#44403c";
      ctx.fillRect(x - 5, y - 12, 2, 5);
      // Torso
      ctx.fillStyle = flash ? "#fff" : bodyColor;
      ctx.fillRect(x - 3, y - 12, 6, 7);
      // Face + Brodie Helmet
      ctx.fillStyle = "#e7cba9";
      ctx.fillRect(x - 1, y - 15, 4, 3);
      ctx.fillStyle = flash ? "#fff" : "#6b7c4f";
      ctx.fillRect(x - 4, y - 17, 9, 3);
      ctx.fillRect(x - 2, y - 18, 5, 1);
      // Weapon
      ctx.fillStyle = "#1f2937";
      if (a.id === "mortar") {
        ctx.fillRect(x + 3, y - 10, 6, 7);
      } else if (a.id === "flamer") {
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(x - 6, y - 12, 3, 6);
        ctx.fillStyle = "#1f2937";
        ctx.fillRect(x + 2, y - 11, 9, 2);
      } else {
        ctx.fillRect(x + 2, y - 11, a.id === "mg" ? 10 : 8, 2);
      }
    }

    if (a.shielded) {
      ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 6, y - 19, 13, 20);
    }

    if (a.hp < a.maxHp) {
      const bw = a.kind === "armor" ? 24 : 11;
      const pct = Math.max(0, a.hp / a.maxHp);
      ctx.fillStyle = "#111";
      ctx.fillRect(x - bw / 2, y - (a.kind === "armor" ? 24 : 22), bw, 2);
      ctx.fillStyle = "#4ade80";
      ctx.fillRect(x - bw / 2, y - (a.kind === "armor" ? 24 : 22), Math.round(bw * pct), 2);
    }
  }

  drawEnemyUnit(ctx, e, theaterId) {
    const x = Math.round(e.x + (e.recoil || 0));
    const bob = e.moving && e.type !== "tank" && e.type !== "armored_car" ? (Math.sin(e.anim * 2) > 0 ? -1 : 0) : 0;
    const y = Math.round(e.y + bob);
    const flash = e.hitFlash > 0;
    const step = e.moving ? (Math.sin(e.anim) > 0 ? 1 : 0) : 0;

    if (e.type === "tank") {
      ctx.fillStyle = flash ? "#fff" : "#4b5563";
      ctx.fillRect(x - 13, y - 14, 26, 11);
      ctx.fillStyle = "#991b1b";
      ctx.fillRect(x - 6, y - 19, 11, 6);
      ctx.fillStyle = "#111827";
      ctx.fillRect(x - 18, y - 16, 12, 3);
      ctx.fillRect(x - 14, y - 4, 28, 5);
    } else if (e.type === "armored_car") {
      ctx.fillStyle = flash ? "#fff" : "#374151";
      ctx.fillRect(x - 11, y - 12, 22, 9);
      ctx.fillStyle = "#991b1b";
      ctx.fillRect(x - 4, y - 16, 9, 4);
      ctx.fillStyle = "#111827";
      ctx.fillRect(x - 14, y - 14, 10, 2);
      ctx.fillRect(x - 9, y - 4, 5, 5);
      ctx.fillRect(x + 4, y - 4, 5, 5);
    } else {
      // Theater-themed enemy uniform & helmet colors
      const uniColor =
        e.type === "flamer" ? "#9a3412" :
        theaterId === "frozen_east" ? "#cbd5e1" :
        theaterId === "desert_sinai" ? "#a16207" :
        theaterId === "night_fortress" ? "#1e293b" : "#64748b";

      const helmColor =
        theaterId === "frozen_east" ? "#475569" :
        theaterId === "desert_sinai" ? "#d97706" :
        theaterId === "night_fortress" ? "#0f172a" : "#334155";

      // Crisp dark contrast shadow/rim so snow/desert enemies pop cleanly
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(x - 4, y - 13, 8, 9);
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(x - 2, y - 5, 2, 5 + step);
      ctx.fillRect(x + 1, y - 5, 2, 5 - step);
      ctx.fillStyle = flash ? "#fff" : uniColor;
      ctx.fillRect(x - 3, y - 12, 6, 7);
      // Face / Gas Mask
      ctx.fillStyle = theaterId === "somme_craters" ? "#3f6212" : "#e7cba9";
      ctx.fillRect(x - 3, y - 15, 4, 3);
      // Helmet + Spike (T1/T2)
      ctx.fillStyle = flash ? "#fff" : helmColor;
      ctx.fillRect(x - 3, y - 17, 7, 3);
      if (theaterId === "western_mud" || theaterId === "somme_craters") {
        ctx.fillRect(x - 1, y - 19, 2, 2);
      }
      // Weapon
      ctx.fillStyle = "#111827";
      ctx.fillRect(x - 10, y - 11, e.type === "mg" ? 10 : 8, 2);
    }

    if (e.hp < e.maxHp) {
      const bw = e.type === "tank" || e.type === "armored_car" ? 22 : 11;
      const pct = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = "#111";
      ctx.fillRect(x - bw / 2, y - (e.type === "tank" ? 23 : 22), bw, 2);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(x - bw / 2, y - (e.type === "tank" ? 23 : 22), Math.round(bw * pct), 2);
    }
  }

  drawParachute(ctx, c, t) {
    const x = Math.round(c.x);
    const y = Math.round(c.y);
    if (c.bonus) {
      // Pulsing golden clickable ring
      const r = 13 + Math.sin(t * 7) * 2.5;
      ctx.strokeStyle = "rgba(250, 204, 21, 0.85)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y - 4, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = c.bonus ? "#fef08a" : "#f5f5f4";
    ctx.beginPath();
    ctx.arc(x, y - 13, 10, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = "#a8a29e";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 9, y - 13);
    ctx.lineTo(x - 3, y - 3);
    ctx.moveTo(x + 9, y - 13);
    ctx.lineTo(x + 3, y - 3);
    ctx.stroke();
    ctx.fillStyle = c.bonus ? "#eab308" : "#ca8a04";
    ctx.fillRect(x - 5, y - 4, 10, 8);
    ctx.fillStyle = "#fff";
    ctx.fillRect(x - 1, y - 2, 2, 4);
  }

  drawProjectile(ctx, p) {
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    if (p.kind === "artillery" || p.kind === "bomb") {
      ctx.fillStyle = "#fde047";
      ctx.fillRect(x - 2, y - 4, 4, 7);
      ctx.fillStyle = "#f97316";
      ctx.fillRect(x - 1, y - 7, 2, 3);
    } else if (p.kind === "mortar" || p.kind === "grenade") {
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(x - 2, y - 2, 4, 4);
      ctx.fillStyle = "#fb923c";
      ctx.fillRect(x - 1, y - 1, 2, 2);
    } else if (p.kind === "shell") {
      ctx.fillStyle = "#fb923c";
      ctx.fillRect(x - 3, y - 2, 6, 3);
    } else if (p.kind === "tracer") {
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(x - 4, y, 7, 1);
    } else {
      ctx.fillStyle = p.side === "ally" ? "#fde047" : "#f87171";
      ctx.fillRect(x - 2, y, 4, 1);
    }
  }

  drawWeather(ctx, type, t) {
    if (type === "rain") {
      ctx.strokeStyle = "rgba(186, 230, 253, 0.28)";
      ctx.lineWidth = 1;
      for (const w of this.weather) {
        const rx = ((w.x - t * w.spd * 0.4) % FIELD_W + FIELD_W) % FIELD_W;
        const ry = (w.y + t * w.spd * 2.2) % GROUND_Y;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 3, ry + 7);
        ctx.stroke();
      }
    } else if (type === "snow") {
      ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
      for (const w of this.weather) {
        const sx = ((w.x + Math.sin(t + w.y) * 18) % FIELD_W + FIELD_W) % FIELD_W;
        const sy = (w.y + t * w.spd * 0.5) % GROUND_Y;
        ctx.fillRect(Math.round(sx), Math.round(sy), w.size, w.size);
      }
    } else if (type === "gas") {
      ctx.fillStyle = "rgba(163, 184, 65, 0.14)";
      ctx.fillRect(0, GROUND_Y - 26, FIELD_W, 28);
      for (let i = 0; i < 6; i++) {
        const gx = ((i * 95 + t * 14) % (FIELD_W + 60)) - 30;
        ctx.fillRect(Math.round(gx), GROUND_Y - 34 + (i % 2) * 8, 55, 12);
      }
    } else if (type === "sandstorm") {
      ctx.fillStyle = "rgba(251, 191, 36, 0.22)";
      for (const w of this.weather) {
        const sx = ((w.x - t * w.spd * 1.8) % FIELD_W + FIELD_W) % FIELD_W;
        const sy = (w.y + Math.sin(t * 2 + w.x) * 8) % GROUND_Y;
        ctx.fillRect(Math.round(sx), Math.round(sy), 6, 1);
      }
    } else if (type === "mist") {
      ctx.fillStyle = "rgba(226, 232, 240, 0.12)";
      for (let i = 0; i < 5; i++) {
        const mx = ((i * 110 + t * 9) % (FIELD_W + 80)) - 40;
        ctx.fillRect(Math.round(mx), GROUND_Y - 40 + (i % 3) * 10, 72, 14);
      }
    }
  }
}
