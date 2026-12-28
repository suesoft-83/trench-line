// Crisp pixel-art HTML5 Canvas battlefield renderer

import { getTheaterForSector } from "./data.js";
import { FIELD_W, FIELD_H, GROUND_Y, ALLY_TRENCH_X, ENEMY_TRENCH_X } from "./combat.js";

export class BattleRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.weather = [];
    for (let i = 0; i < 48; i++) {
      this.weather.push({
        x: Math.random() * FIELD_W,
        y: Math.random() * FIELD_H,
        spd: 40 + Math.random() * 80,
        size: 1 + Math.floor(Math.random() * 2)
      });
    }
  }

  render(engine) {
    const ctx = this.ctx;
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

    // Night Searchlights & Flares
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

    // Pixel ground speckles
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

    // Burning Craters (Artillery Supremacy Doctrine)
    for (const bz of engine.burnZones) {
      ctx.fillStyle = "rgba(249, 115, 22, 0.45)";
      ctx.fillRect(Math.round(bz.x - bz.r * 0.7), GROUND_Y - 3, Math.round(bz.r * 1.4), 6);
      ctx.fillStyle = "rgba(253, 224, 71, 0.65)";
      ctx.fillRect(Math.round(bz.x - bz.r * 0.4), GROUND_Y - 2, Math.round(bz.r * 0.8), 3);
    }

    // 4. Allied Trench, Barbed Wire & Pillbox
    this.drawAlliedTrench(ctx, pal, engine.state);

    // 5. Enemy Trench / Boss Bunker
    this.drawEnemyBunker(ctx, pal, engine.bunker, theater);

    // 6. Units
    for (const a of engine.allies) {
      this.drawAllyUnit(ctx, a, t);
    }
    for (const e of engine.enemies) {
      this.drawEnemyUnit(ctx, e);
    }

    // 7. Parachute Supply Drops
    for (const c of engine.parachutes) {
      this.drawParachute(ctx, c);
    }

    // 8. Projectiles
    for (const p of engine.projectiles) {
      this.drawProjectile(ctx, p);
    }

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

    // 10. Theater Weather Overlay
    this.drawWeather(ctx, theater.weather, t);

    // 11. Whistle Charge Banner Tint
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
    // Ruined trees / posts / peaks
    if (theaterId === "desert_sinai") {
      // Distant palm/ruin silhouettes
      ctx.fillRect(140, 146, 12, 16);
      ctx.fillRect(320, 142, 18, 20);
    } else {
      // Shattered trees & posts
      const posts = [110, 195, 285, 365];
      for (const px of posts) {
        ctx.fillRect(px, 140, 3, 22);
        ctx.fillRect(px - 4, 145, 5, 2);
        ctx.fillRect(px + 2, 148, 5, 2);
      }
    }
  }

  drawNightEffects(ctx, t) {
    // Sweeping searchlight beams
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
    // Star flare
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
    // Sandbags & wooden parapet
    ctx.fillStyle = pal.trenchWood;
    ctx.fillRect(0, GROUND_Y - 10, ALLY_TRENCH_X, 26);
    ctx.fillStyle = "#8c7a5b";
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(ALLY_TRENCH_X - 8, GROUND_Y - 14 + i * 4, 12, 3);
    }
    // Allied flag
    ctx.fillStyle = "#d6d3d1";
    ctx.fillRect(14, GROUND_Y - 34, 2, 24);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(16, GROUND_Y - 34, 12, 8);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(20, GROUND_Y - 31, 4, 2);

    // Concrete Pillbox if built
    if ((state.trench.pillbox || 0) > 0) {
      ctx.fillStyle = "#64748b";
      ctx.fillRect(ALLY_TRENCH_X - 18, GROUND_Y - 22, 20, 14);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(ALLY_TRENCH_X - 5, GROUND_Y - 17, 7, 3);
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(ALLY_TRENCH_X + 2, GROUND_Y - 16, 7, 2); // turret barrel
    }

    // Field Hospital tent if built
    if ((state.trench.hospital || 0) > 0) {
      ctx.fillStyle = "#e7e5e4";
      ctx.fillRect(2, GROUND_Y - 22, 16, 12);
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(9, GROUND_Y - 19, 2, 6);
      ctx.fillRect(7, GROUND_Y - 17, 6, 2);
    }

    // Barbed Wire if built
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

  drawEnemyBunker(ctx, pal, bunker, theater) {
    if (!bunker) return;
    const bx = bunker.x;
    const isBoss = bunker.isBoss;
    const w = isBoss ? 44 : 28;
    const h = isBoss ? 34 : 20;

    ctx.fillStyle = bunker.hitFlash > 0 ? "#ffffff" : (isBoss ? "#3f2e2e" : "#4b5563");
    ctx.fillRect(bx - w / 2, GROUND_Y - h + 4, w, h);

    // Roof / armor trim
    ctx.fillStyle = isBoss ? "#991b1b" : "#374151";
    ctx.fillRect(bx - w / 2 - 2, GROUND_Y - h + 2, w + 4, 5);

    // Gun slit & barrel
    ctx.fillStyle = "#111827";
    ctx.fillRect(bx - w / 2 + 2, GROUND_Y - h / 2, 10, 4);
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(bx - w / 2 - (isBoss ? 12 : 6), GROUND_Y - h / 2 + 1, isBoss ? 14 : 8, isBoss ? 4 : 2);

    // Boss extra turret / details
    if (isBoss) {
      ctx.fillStyle = "#52525b";
      ctx.fillRect(bx - 10, GROUND_Y - h - 8, 22, 10);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(bx - 2, GROUND_Y - h - 5, 6, 3);
      ctx.fillStyle = "#27272a";
      ctx.fillRect(bx - 24, GROUND_Y - h - 5, 16, 3);
    }

    // Enemy crimson flag
    ctx.fillStyle = "#9ca3af";
    ctx.fillRect(bx + 8, GROUND_Y - h - 16, 2, 18);
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(bx + 10, GROUND_Y - h - 16, 11, 7);

    // Mini HP bar above bunker
    const pct = Math.max(0, bunker.hp / bunker.maxHp);
    ctx.fillStyle = "#111";
    ctx.fillRect(bx - 20, GROUND_Y - h - 22, 40, 4);
    ctx.fillStyle = isBoss ? "#ef4444" : "#f97316";
    ctx.fillRect(bx - 19, GROUND_Y - h - 21, Math.round(38 * pct), 2);
  }

  drawAllyUnit(ctx, a, t) {
    const x = Math.round(a.x);
    const y = Math.round(a.y);
    const flash = a.hitFlash > 0;
    const step = Math.sin(a.anim) > 0 ? 1 : 0;

    if (a.kind === "air") {
      // Biplane Bomber
      ctx.fillStyle = flash ? "#fff" : "#65a30d";
      ctx.fillRect(x - 14, y - 3, 24, 5);
      ctx.fillStyle = "#a3e635";
      ctx.fillRect(x - 8, y - 7, 14, 3); // top wing
      ctx.fillRect(x - 6, y + 2, 12, 2); // bottom wing
      ctx.fillStyle = "#fde047";
      ctx.fillRect(x + 10, y - 4 + (Math.floor(t * 30) % 2), 2, 7); // propeller
      return;
    }

    if (a.kind === "armor") {
      // Mark IV Heavy Tank
      ctx.fillStyle = flash ? "#fff" : "#365314";
      ctx.fillRect(x - 13, y - 13, 26, 11);
      ctx.fillStyle = "#4d7c0f";
      ctx.fillRect(x - 7, y - 18, 13, 6); // turret
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(x + 6, y - 16, 12, 3); // cannon
      ctx.fillStyle = "#1c1917";
      ctx.fillRect(x - 14, y - 4, 28, 5); // treads
      ctx.fillStyle = "#78716c";
      for (let wx = -11; wx <= 10; wx += 5) {
        ctx.fillRect(x + wx + step, y - 3, 2, 2);
      }
    } else {
      // Pixel Infantry variants
      const bodyColor =
        a.id === "stormtrooper" ? "#334155" :
        a.id === "flamer" ? "#b45309" :
        a.id === "mortar" ? "#3f6212" :
        a.id === "mg" ? "#4d7c0f" :
        a.id === "raider" ? "#713f12" : "#576838";

      // Legs
      ctx.fillStyle = "#292524";
      ctx.fillRect(x - 2, y - 4, 2, 4 + step);
      ctx.fillRect(x + 1, y - 4, 2, 4 - step);
      // Torso
      ctx.fillStyle = flash ? "#fff" : bodyColor;
      ctx.fillRect(x - 3, y - 10, 6, 6);
      // Helmet
      ctx.fillStyle = flash ? "#fff" : "#6b7c4f";
      ctx.fillRect(x - 3, y - 14, 7, 4);
      // Weapon
      ctx.fillStyle = "#1f2937";
      if (a.id === "mortar") {
        ctx.fillRect(x + 3, y - 8, 5, 6);
      } else if (a.id === "flamer") {
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(x - 5, y - 10, 2, 5); // fuel tank
        ctx.fillStyle = "#1f2937";
        ctx.fillRect(x + 2, y - 9, 8, 2);
      } else {
        ctx.fillRect(x + 2, y - 9, a.id === "mg" ? 9 : 7, 2);
      }
    }

    // Reactive shield shimmer
    if (a.shielded) {
      ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 5, y - 16, 11, 17);
    }

    // Health bar if damaged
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
    const x = Math.round(e.x);
    const y = Math.round(e.y);
    const flash = e.hitFlash > 0;
    const step = Math.sin(e.anim) > 0 ? 1 : 0;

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
      // Spiked helmet silhouette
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
