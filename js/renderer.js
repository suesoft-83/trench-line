// Crisp DPR-aware pixel-art HTML5 Canvas battlefield renderer

import { getTheaterForSector } from "./data.js";
import { FIELD_W, FIELD_H, GROUND_Y, ALLY_TRENCH_X, ENEMY_TRENCH_X } from "./combat.js";
import { fmt } from "./utils.js";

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

    // 1. Sky Gradient
    const grad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    grad.addColorStop(0, pal.skyTop);
    grad.addColorStop(1, pal.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FIELD_W, GROUND_Y);

    if (theater.weather === "night") {
      this.drawNightEffects(ctx, t);
    }

    // Distant Clouds / Smoke
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 115 + t * (4 + i)) % (FIELD_W + 90)) - 45;
      ctx.fillRect(Math.round(cx), 22 + (i % 3) * 18, 54, 10);
      ctx.fillRect(Math.round(cx) + 10, 16 + (i % 3) * 18, 32, 6);
    }

    // 2. Parallax Hills / Silhouettes
    this.drawHills(ctx, pal.hillFar, 122, 24, 0.014, 1.3);
    this.drawHills(ctx, pal.hillNear, 140, 18, 0.022, 3.7);
    this.drawRuins(ctx, pal.hillNear, theater.id);

    // 3. Ground & No Man's Land
    ctx.fillStyle = pal.groundTop;
    ctx.fillRect(0, GROUND_Y - 2, FIELD_W, 18);
    ctx.fillStyle = pal.groundDeep;
    ctx.fillRect(0, GROUND_Y + 14, FIELD_W, FIELD_H - GROUND_Y - 14);

    ctx.fillStyle = "rgba(0,0,0,0.22)";
    for (let x = 8; x < FIELD_W; x += 18) {
      ctx.fillRect(x, GROUND_Y + 4 + ((x * 7) % 9), 4, 2);
      ctx.fillRect(x + 7, GROUND_Y + 18 + ((x * 13) % 24), 5, 2);
    }

    // Shell Craters
    for (const c of engine.craters) {
      ctx.fillStyle = "rgba(0,0,0,0.36)";
      ctx.fillRect(Math.round(c.x - c.r), GROUND_Y + 1, Math.round(c.r * 2), 4);
      ctx.fillStyle = "rgba(0,0,0,0.2)";
      ctx.fillRect(Math.round(c.x - c.r * 0.7), GROUND_Y - 1, Math.round(c.r * 1.4), 2);
    }

    // Burning Craters
    for (const bz of engine.burnZones) {
      ctx.fillStyle = "rgba(249, 115, 22, 0.45)";
      ctx.fillRect(Math.round(bz.x - bz.r * 0.7), GROUND_Y - 3, Math.round(bz.r * 1.4), 6);
      ctx.fillStyle = "rgba(253, 224, 71, 0.65)";
      ctx.fillRect(Math.round(bz.x - bz.r * 0.4), GROUND_Y - 2, Math.round(bz.r * 0.8), 3);
    }

    // 4. Allied Trench, Barbed Wire & Pillbox
    this.drawAlliedTrench(ctx, pal, engine.state);

    // 5. Enemy Trench / Distinct Theater Boss Bunker
    this.drawEnemyBunker(ctx, pal, engine.bunker, theater, t);

    // 6. Units
    for (const a of engine.allies) this.drawAllyUnit(ctx, a, t);
    for (const e of engine.enemies) this.drawEnemyUnit(ctx, e);

    // 7. Parachute Supply Drops
    for (const c of engine.parachutes) this.drawParachute(ctx, c);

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

    // 10. Theater Weather
    this.drawWeather(ctx, theater.weather, t);

    // 11. Whistle Charge Tint
    if (engine.state.abilities.whistleActive > 0) {
      ctx.fillStyle = "rgba(74, 222, 128, 0.08)";
      ctx.fillRect(0, 0, FIELD_W, FIELD_H);
    }

    // 12. Floating Damage / Bond Numbers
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

    // 13. Dramatic On-Canvas Sector / Theater Transition Banner
    if (engine.sectorBanner) {
      const b = engine.sectorBanner;
      const alpha = Math.min(1, b.life / 0.45, (b.maxLife - b.life) / 0.18 + 0.2);
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = "rgba(12, 16, 11, 0.82)";
      ctx.fillRect(88, 66, 304, 42);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(88, 66, 304, 42);
      ctx.font = "bold 12px monospace";
      ctx.fillStyle = b.color;
      ctx.fillText(b.text, FIELD_W / 2, 84);
      if (b.sub) {
        ctx.font = "bold 9px monospace";
        ctx.fillStyle = "#e8e4d5";
        ctx.fillText(b.sub, FIELD_W / 2, 99);
      }
      ctx.globalAlpha = 1;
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

  drawRuins(ctx, color, theaterId) {
    ctx.fillStyle = color;
    if (theaterId === "desert_sinai") {
      ctx.fillRect(140, 146, 12, 16);
      ctx.fillRect(320, 142, 18, 20);
    } else {
      const posts = [110, 195, 285, 365];
      for (const px of posts) {
        ctx.fillRect(px, 140, 3, 22);
        ctx.fillRect(px - 4, 145, 5, 2);
        ctx.fillRect(px + 2, 148, 5, 2);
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
      ctx.lineTo(originX + Math.cos(angle - 0.09) * 200, GROUND_Y + Math.sin(angle - 0.09) * 200);
      ctx.lineTo(originX + Math.cos(angle + 0.09) * 200, GROUND_Y + Math.sin(angle + 0.09) * 200);
      ctx.closePath();
      ctx.fill();
    }
    const fy = 26 + ((t * 10) % 70);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(240, Math.round(fy), 3, 3);
    ctx.fillStyle = "rgba(254, 240, 138, 0.16)";
    ctx.beginPath();
    ctx.arc(241, fy + 1, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawAlliedTrench(ctx, pal, state) {
    ctx.fillStyle = pal.trenchWood;
    ctx.fillRect(0, GROUND_Y - 10, ALLY_TRENCH_X, 26);
    ctx.fillStyle = "#8c7a5b";
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(ALLY_TRENCH_X - 8, GROUND_Y - 14 + i * 4, 12, 3);
    }
    ctx.fillStyle = "#d6d3d1";
    ctx.fillRect(14, GROUND_Y - 34, 2, 24);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(16, GROUND_Y - 34, 12, 8);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(20, GROUND_Y - 31, 4, 2);

    if ((state.trench.pillbox || 0) > 0) {
      ctx.fillStyle = "#64748b";
      ctx.fillRect(ALLY_TRENCH_X - 18, GROUND_Y - 22, 20, 14);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(ALLY_TRENCH_X - 5, GROUND_Y - 17, 7, 3);
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(ALLY_TRENCH_X + 2, GROUND_Y - 16, 7, 2);
    }

    if ((state.trench.hospital || 0) > 0) {
      ctx.fillStyle = "#e7e5e4";
      ctx.fillRect(2, GROUND_Y - 22, 16, 12);
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(9, GROUND_Y - 19, 2, 6);
      ctx.fillRect(7, GROUND_Y - 17, 6, 2);
    }

    if ((state.trench.barbed_wire || 0) > 0) {
      ctx.strokeStyle = "#9ca3af";
      ctx.lineWidth = 1;
      for (let x = ALLY_TRENCH_X + 16; x <= ALLY_TRENCH_X + 64; x += 12) {
        ctx.beginPath();
        ctx.moveTo(x - 3, GROUND_Y + 1);
        ctx.lineTo(x + 3, GROUND_Y - 7);
        ctx.moveTo(x + 3, GROUND_Y + 1);
        ctx.lineTo(x - 3, GROUND_Y - 7);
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
    const w = isBoss ? 48 : 28;
    const h = isBoss ? 36 : 20;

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
      // Theater-distinct Boss Bunker silhouettes
      const bt = theater.bossType;
      ctx.fillStyle = flash ? "#ffffff" : "#3f2e2e";
      ctx.fillRect(bx - 24, GROUND_Y - 32, 48, 36);
      ctx.fillStyle = "#991b1b";
      ctx.fillRect(bx - 26, GROUND_Y - 34, 52, 5);

      if (bt === "train") {
        // Armored Snow Train
        ctx.fillStyle = "#1f2937";
        ctx.fillRect(bx - 26, GROUND_Y - 4, 52, 6);
        ctx.fillStyle = "#64748b";
        ctx.fillRect(bx - 12, GROUND_Y - 44, 8, 12); // smokestack
        ctx.fillStyle = "rgba(226,232,240,0.45)";
        ctx.fillRect(bx - 10 + Math.sin(t * 4) * 3, GROUND_Y - 52, 10, 5);
      } else if (bt === "howitzer" || bt === "siegegun") {
        // Giant angled siege cannon
        ctx.fillStyle = "#27272a";
        ctx.fillRect(bx - 38 + rec, GROUND_Y - 36, 26, 6);
        ctx.fillStyle = "#52525b";
        ctx.fillRect(bx - 14, GROUND_Y - 42, 24, 10);
      } else if (bt === "landship") {
        // Desert Landship treads & sponsons
        ctx.fillStyle = "#1c1917";
        ctx.fillRect(bx - 28, GROUND_Y - 6, 56, 8);
        ctx.fillStyle = "#92400e";
        ctx.fillRect(bx - 22, GROUND_Y - 28, 44, 22);
      } else if (bt === "citadel") {
        // Dreadnought Citadel multi-tier tower
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(bx - 18, GROUND_Y - 48, 36, 16);
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(bx - 14, GROUND_Y - 42, 12, 3);
        ctx.fillRect(bx - 22, GROUND_Y - 24, 16, 4);
      } else {
        // Iron Pillbox dome & twin guns
        ctx.fillStyle = "#52525b";
        ctx.fillRect(bx - 14, GROUND_Y - 42, 28, 10);
      }
      // Main boss cannon barrel
      ctx.fillStyle = "#111827";
      ctx.fillRect(bx - 36 + rec, GROUND_Y - 22, 18, 4);
    }

    // Enemy crimson flag
    ctx.fillStyle = "#9ca3af";
    ctx.fillRect(bx + 10, GROUND_Y - h - 18, 2, 20);
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(bx + 12, GROUND_Y - h - 18, 12, 7);

    // Bunker HP bar
    const pct = Math.max(0, bunker.hp / bunker.maxHp);
    const barW = isBoss ? 52 : 38;
    ctx.fillStyle = "#111";
    ctx.fillRect(bx - barW / 2, GROUND_Y - h - 25, barW, 5);
    ctx.fillStyle = isBoss ? "#ef4444" : "#f97316";
    ctx.fillRect(bx - barW / 2 + 1, GROUND_Y - h - 24, Math.round((barW - 2) * pct), 3);
  }

  drawAllyUnit(ctx, a, t) {
    const x = Math.round(a.x - (a.recoil || 0));
    const bob = a.moving && a.kind !== "air" && a.kind !== "armor" ? (Math.sin(a.anim * 2) > 0 ? -1 : 0) : 0;
    const y = Math.round(a.y + bob);
    const flash = a.hitFlash > 0;
    const step = a.moving ? (Math.sin(a.anim) > 0 ? 1 : 0) : 0;

    if (a.kind === "air") {
      // Ground shadow on No Man's Land
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(x - 10, GROUND_Y + 2, 20, 3);
      // Biplane Bomber
      ctx.fillStyle = flash ? "#fff" : "#65a30d";
      ctx.fillRect(x - 14, y - 3, 24, 5);
      ctx.fillStyle = "#a3e635";
      ctx.fillRect(x - 8, y - 7, 14, 3);
      ctx.fillRect(x - 6, y + 2, 12, 2);
      ctx.fillStyle = "#fde047";
      ctx.fillRect(x + 10, y - 4 + (Math.floor(t * 36) % 2), 2, 7);
      return;
    }

    if (a.kind === "armor") {
      ctx.fillStyle = flash ? "#fff" : "#365314";
      ctx.fillRect(x - 13, y - 13, 26, 11);
      ctx.fillStyle = "#4d7c0f";
      ctx.fillRect(x - 7, y - 18, 13, 6);
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(x + 6, y - 16, 12, 3);
      ctx.fillStyle = "#1c1917";
      ctx.fillRect(x - 14, y - 4, 28, 5);
      ctx.fillStyle = "#78716c";
      const treadOffset = Math.floor(t * 14) % 4;
      for (let wx = -11; wx <= 10; wx += 5) {
        ctx.fillRect(x + wx + (a.moving ? treadOffset % 2 : 0), y - 3, 2, 2);
      }
    } else {
      const bodyColor =
        a.id === "stormtrooper" ? "#334155" :
        a.id === "flamer" ? "#b45309" :
        a.id === "mortar" ? "#3f6212" :
        a.id === "mg" ? "#4d7c0f" :
        a.id === "raider" ? "#713f12" : "#576838";

      ctx.fillStyle = "#292524";
      ctx.fillRect(x - 2, y - 4, 2, 4 + step);
      ctx.fillRect(x + 1, y - 4, 2, 4 - step);
      ctx.fillStyle = flash ? "#fff" : bodyColor;
      ctx.fillRect(x - 3, y - 10, 6, 6);
      ctx.fillStyle = flash ? "#fff" : "#6b7c4f";
      ctx.fillRect(x - 3, y - 14, 7, 4);
      ctx.fillStyle = "#1f2937";
      if (a.id === "mortar") {
        ctx.fillRect(x + 3, y - 8, 5, 6);
      } else if (a.id === "flamer") {
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(x - 5, y - 10, 2, 5);
        ctx.fillStyle = "#1f2937";
        ctx.fillRect(x + 2, y - 9, 8, 2);
      } else {
        ctx.fillRect(x + 2, y - 9, a.id === "mg" ? 9 : 7, 2);
      }
    }

    if (a.shielded) {
      ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 5, y - 16, 11, 17);
    }

    if (a.hp < a.maxHp) {
      const bw = a.kind === "armor" ? 22 : 10;
      const pct = Math.max(0, a.hp / a.maxHp);
      ctx.fillStyle = "#111";
      ctx.fillRect(x - bw / 2, y - (a.kind === "armor" ? 22 : 18), bw, 2);
      ctx.fillStyle = "#4ade80";
      ctx.fillRect(x - bw / 2, y - (a.kind === "armor" ? 22 : 18), Math.round(bw * pct), 2);
    }
  }

  drawEnemyUnit(ctx, e) {
    const x = Math.round(e.x + (e.recoil || 0));
    const bob = e.moving && e.type !== "tank" ? (Math.sin(e.anim * 2) > 0 ? -1 : 0) : 0;
    const y = Math.round(e.y + bob);
    const flash = e.hitFlash > 0;
    const step = e.moving ? (Math.sin(e.anim) > 0 ? 1 : 0) : 0;

    if (e.type === "tank") {
      ctx.fillStyle = flash ? "#fff" : "#4b5563";
      ctx.fillRect(x - 12, y - 12, 24, 10);
      ctx.fillStyle = "#991b1b";
      ctx.fillRect(x - 5, y - 16, 10, 5);
      ctx.fillStyle = "#111827";
      ctx.fillRect(x - 16, y - 14, 11, 3);
      ctx.fillRect(x - 13, y - 3, 26, 4);
    } else {
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(x - 2, y - 4, 2, 4 + step);
      ctx.fillRect(x + 1, y - 4, 2, 4 - step);
      ctx.fillStyle = flash ? "#fff" : (e.type === "mg" ? "#475569" : "#64748b");
      ctx.fillRect(x - 3, y - 10, 6, 6);
      ctx.fillStyle = flash ? "#fff" : "#334155";
      ctx.fillRect(x - 3, y - 14, 6, 4);
      ctx.fillRect(x - 1, y - 16, 2, 2);
      ctx.fillStyle = "#111827";
      ctx.fillRect(x - 9, y - 9, 7, 2);
    }

    if (e.hp < e.maxHp) {
      const bw = e.type === "tank" ? 20 : 10;
      const pct = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = "#111";
      ctx.fillRect(x - bw / 2, y - (e.type === "tank" ? 20 : 19), bw, 2);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(x - bw / 2, y - (e.type === "tank" ? 20 : 19), Math.round(bw * pct), 2);
    }
  }

  drawParachute(ctx, c) {
    const x = Math.round(c.x);
    const y = Math.round(c.y);
    ctx.fillStyle = "#f5f5f4";
    ctx.beginPath();
    ctx.arc(x, y - 12, 9, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = "#a8a29e";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - 8, y - 12);
    ctx.lineTo(x - 3, y - 3);
    ctx.moveTo(x + 8, y - 12);
    ctx.lineTo(x + 3, y - 3);
    ctx.stroke();
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(x - 4, y - 4, 8, 7);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(x - 1, y - 2, 2, 3);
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
