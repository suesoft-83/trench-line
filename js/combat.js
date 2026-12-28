// Real-time side-view trench warfare simulation (Round 2: Support Shots, Bonus Crates, Damage States, Enemy Variety)

import { UNITS, getTheaterForSector } from "./data.js";
import {
  computeMultipliers, getUnitStats, getSectorEnemyStats,
  getPassiveBondsPerSec, trackDailyProgress, checkAchievements
} from "./state.js";
import { sound } from "./audio.js";
import { crazySdk } from "./crazySdk.js";
import { fmt, clamp, randRange } from "./utils.js";

export const FIELD_W = 480;
export const FIELD_H = 240;
export const GROUND_Y = 182;
export const ALLY_TRENCH_X = 52;
export const ENEMY_TRENCH_X = 432;
export const MAX_PARTICLES = 180;
export const MAX_PROJECTILES = 90;
export const MAX_POPUPS = 36;
export const MAX_CRATERS = 16;
export const MAX_BURNZONES = 8;

export class CombatEngine {
  constructor(state, onEvent) {
    this.state = state;
    this.onEvent = onEvent || (() => {});
    this.allies = [];
    this.enemies = [];
    this.projectiles = [];
    this.particles = [];
    this.popups = [];
    this.craters = [];
    this.burnZones = [];
    this.parachutes = [];
    this.spawnTimers = {};
    this.enemySpawnTimer = 0.8;
    this.pillboxTimer = 0;
    this.hospitalTimer = 0;
    this.railwayTimer = 14;
    this.bonusCrateTimer = 26;
    this.supportShotCd = 0;
    this.passiveAccum = 0;
    this.shakeTime = 0;
    this.shakeAmp = 0;
    this.time = 0;
    this.bunker = null;
    this.artilleryTargeting = false;
    this.sectorBanner = null;
    this.bossStallSec = 0;
    this.bossTelegraph = null;
    this.bossSpecialCd = 6.5;
    this.bossTelegraph = null;
    this.bossSpecialCd = 6.5;
    this.bossTelegraph = null;
    this.bossSpecialCd = 6.5;
    this.pillboxFlash = 0;
    this.hospitalPulse = 0;
    this.breakthroughCharge = 0;
    this.breakthroughTimer = 0;
    this.allySpawnCounter = 0;
    this.resetSector(true);
  }

  setState(newState) {
    this.state = newState;
    this.resetSector(true);
  }

  showBanner(text, sub = "", color = "#fde047") {
    this.sectorBanner = { text, sub, color, life: 2.1, maxLife: 2.1 };
  }

  resetSector(fullClear = false) {
    const sectorStats = getSectorEnemyStats(this.state.sector);
    this.bunker = {
      x: ENEMY_TRENCH_X,
      y: GROUND_Y,
      hp: sectorStats.bunkerHp,
      maxHp: sectorStats.bunkerHp,
      isBoss: sectorStats.isBoss,
      fireTimer: 2.2,
      hitFlash: 0,
      recoil: 0
    };
    this.enemies = [];
    this.projectiles = [];
    this.burnZones = [];
    this.craters = [];
    for (let i = 0; i < 4; i++) {
      this.craters.push({ x: randRange(115, 380), r: randRange(6, 12) });
    }
    if (fullClear) {
      this.allies = [];
      this.particles = [];
      this.popups = [];
      this.parachutes = [];
      for (const u of UNITS) this.spawnTimers[u.id] = 0;
      this.spawnAlly(UNITS[0], 0);
    } else {
      for (const a of this.allies) {
        if (a.kind !== "air") {
          a.x = ALLY_TRENCH_X + randRange(0, 26);
          a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.35);
        }
      }
    }
    this.spawnEnemy(340);
    this.spawnEnemy(388);
    this.enemySpawnTimer = 1.6;
    this.bossStallSec = 0;
    if (sectorStats.isBoss) {
      const { theater } = getTheaterForSector(this.state.sector);
      this.showBanner("⚠ BOSS BUNKER", theater.bossName.toUpperCase(), "#f87171");
    }
  }

  addShake(amp, dur = 0.22) {
    this.shakeAmp = Math.max(this.shakeAmp, amp);
    this.shakeTime = Math.max(this.shakeTime, dur);
  }

  addPopup(x, y, text, color = "#fde047", big = false) {
    if (this.popups.length >= MAX_POPUPS) this.popups.shift();
    this.popups.push({ x, y, text, color, big, life: 0.95, maxLife: 0.95 });
  }

  addParticles(x, y, count, color, speedMin = 20, speedMax = 80, gravity = 160, size = 2) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const ang = randRange(-Math.PI, 0);
      const spd = randRange(speedMin, speedMax);
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd + randRange(-15, 15),
        vy: Math.sin(ang) * spd - randRange(5, 25),
        life: randRange(0.25, 0.65),
        maxLife: 0.65,
        color,
        gravity,
        size
      });
    }
  }

  spawnExplosion(x, y, radius, big = false) {
    sound.playExplosion(big);
    this.addShake(big ? 4.8 : 2.2, big ? 0.34 : 0.16);
    this.addParticles(x, y - 2, big ? 22 : 10, "#fb923c", 32, big ? 130 : 75, 180, big ? 3 : 2);
    this.addParticles(x, y - 4, big ? 14 : 6, "#fde047", 24, big ? 95 : 55, 85, 2);
    this.addParticles(x, y, big ? 14 : 5, "#57534e", 15, 65, 130, 3);
    this.addParticles(x, y - 6, big ? 8 : 3, "#fef08a", 12, 42, -35, 1.5);
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push({
      x, y: y - 4, vx: 0, vy: 0,
      life: 0.3, maxLife: 0.3,
      ring: true, maxRadius: Math.max(16, radius * 0.88),
      color: big ? "#fde047" : "#fb923c"
    });
    if (this.craters.length >= MAX_CRATERS) this.craters.shift();
    if (this.craters.length < MAX_CRATERS) {
      this.craters.push({ x: clamp(x, 90, 405), r: big ? 13 : 8 });
    }
  }

  spawnAlly(unitDef, offsetX = 0) {
    if (this.allies.length >= 36) return;
    const lv = this.state.units[unitDef.id] || 0;
    if (lv <= 0) return;
    const mults = computeMultipliers(this.state);
    const stats = getUnitStats(unitDef, lv, mults, this.state);

    const isAir = unitDef.kind === "air";
    this.allySpawnCounter += 1;
    const isAce = this.allySpawnCounter % 10 === 0;
    const aceMult = isAce ? 2 : 1;
    if (isAce) {
      this.addPopup(isAir ? 36 : ALLY_TRENCH_X + 12, isAir ? 38 : GROUND_Y - 26, "★ ACE!", "#fde047", true);
      this.addParticles(isAir ? 20 : ALLY_TRENCH_X + 10, isAir ? 48 : GROUND_Y - 10, 6, "#fde047", 20, 60, 40, 2);
    }
    this.allies.push({
      id: unitDef.id,
      kind: unitDef.kind,
      isAce,
      x: isAir ? -24 : ALLY_TRENCH_X + 6 + offsetX + randRange(-3, 3),
      y: isAir ? 48 + randRange(-8, 8) : GROUND_Y + randRange(-3, 3),
      hp: stats.hp * aceMult,
      maxHp: stats.hp * aceMult,
      dmg: stats.dmg * aceMult,
      range: unitDef.range,
      speed: stats.speed,
      fireRate: stats.fireRate,
      fireCd: randRange(0.1, 0.45),
      projectile: unitDef.projectile,
      splash: unitDef.splash,
      bonusCrit: unitDef.bonusCrit || 0,
      anim: Math.random() * 10,
      hitFlash: 0,
      recoil: 0,
      moving: true,
      shielded: false
    });
  }

  spawnEnemy(forceX = null) {
    if (this.enemies.length >= 26) return;
    const s = this.state.sector;
    const secStats = getSectorEnemyStats(s);
    const r = Math.random();
    let type = "rifle";
    let hpMult = 1;
    let dmgMult = 1;
    let range = 86;
    let speed = 28;
    let fireRate = 0.95;

    if (s >= 18 && r > 0.88) {
      type = "armored_car";
      hpMult = 2.6;
      dmgMult = 1.6;
      range = 132;
      speed = 24;
      fireRate = 1.6;
    } else if (s >= 12 && r > 0.78) {
      type = "tank";
      hpMult = 3.2;
      dmgMult = 1.9;
      range = 125;
      speed = 15;
      fireRate = 0.5;
    } else if (s >= 9 && r > 0.65) {
      type = "flamer";
      hpMult = 1.5;
      dmgMult = 1.45;
      range = 62;
      speed = 31;
      fireRate = 1.5;
    } else if (s >= 6 && r > 0.52) {
      type = "mg";
      hpMult = 1.35;
      dmgMult = 0.85;
      range = 115;
      speed = 22;
      fireRate = 2.0;
    } else if (s >= 3 && r > 0.38) {
      type = "grenadier";
      hpMult = 1.15;
      dmgMult = 1.3;
      range = 76;
      speed = 31;
      fireRate = 0.6;
    }

    const { theater } = getTheaterForSector(s);
    if (theater.id === "western_mud") speed *= 0.92;

    this.enemies.push({
      type,
      x: forceX !== null ? forceX : ENEMY_TRENCH_X - 10 + randRange(-4, 4),
      y: GROUND_Y + randRange(-3, 3),
      hp: secStats.troopHp * hpMult,
      maxHp: secStats.troopHp * hpMult,
      dmg: secStats.troopDmg * dmgMult,
      range,
      speed,
      fireRate,
      fireCd: randRange(0.2, 0.8),
      bondValue: Math.round(secStats.killBond * (type === "tank" || type === "armored_car" ? 2.5 : 1)),
      anim: Math.random() * 10,
      hitFlash: 0,
      recoil: 0,
      moving: true
    });
  }

  // Clickable Gold Bonus Parachute Crate check
  tryTapParachute(fieldX, fieldY) {
    for (let i = this.parachutes.length - 1; i >= 0; i--) {
      const c = this.parachutes[i];
      if (Math.hypot(c.x - fieldX, (c.y - 6) - fieldY) <= 30) {
        const mult = c.bonus ? 2.5 : 1.25;
        const reward = Math.round(c.reward * mult);
        this.state.bonds += reward;
        this.state.totalBondsEarned += reward;
        let msg = `CRATE +${fmt(reward)}★`;
        if (c.bonus && this.state.highestSector >= 5 && Math.random() < 0.25) {
          this.state.medals += 1;
          msg += " +1◈!";
        }
        sound.playVictory();
        this.addPopup(c.x, c.y - 14, msg, "#fde047", true);
        this.addParticles(c.x, c.y, 14, "#fde047", 25, 85, 110, 2.5);
        this.parachutes.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  // Snappy active-play Trench Support Shot when Artillery is on cooldown (0.25s CD)
  triggerSupportShot(targetX) {
    if (this.supportShotCd > 0) return false;
    this.supportShotCd = 0.25;
    const mults = computeMultipliers(this.state);
    const tx = clamp(targetX, ALLY_TRENCH_X + 20, ENEMY_TRENCH_X + 6);

    let topDps = 8;
    for (const u of UNITS) {
      const lv = this.state.units[u.id] || 0;
      if (lv > 0) {
        const st = getUnitStats(u, lv, mults, this.state);
        if (st.dps > topDps) topDps = st.dps;
      }
    }
    const dmg = topDps * 0.42;
    const flight = 0.24;
    const g = 240;
    const sx = ALLY_TRENCH_X + 6;
    const sy = GROUND_Y - 14;
    const vx = (tx - sx) / flight;
    const vy = ((GROUND_Y - sy) - 0.5 * g * flight * flight) / flight;

    this.projectiles.push({
      side: "ally",
      kind: "grenade",
      x: sx,
      y: sy,
      vx,
      vy,
      gravity: g,
      dmg,
      splash: 32,
      isCrit: Math.random() < mults.critChance
    });
    this.addParticles(sx + 2, sy, 3, "#fef08a", 15, 45, 20, 2);
    sound.playShot();
    return true;
  }

  triggerWhistle() {
    if (this.state.abilities.whistleCd > 0) return false;
    const mults = computeMultipliers(this.state);
    const inf2 = this.state.doctrine.inf_2 || 0;
    this.state.abilities.whistleActive = 12 + inf2 * 4;
    this.state.abilities.whistleCd = 35 * mults.cooldownMult;
    this.state.stats.abilitiesUsed += 1;
    trackDailyProgress(this.state, "abilities", 1);
    sound.playWhistle();
    this.addPopup(ALLY_TRENCH_X + 46, GROUND_Y - 40, "OVER THE TOP!", "#4ade80", true);
    checkAchievements(this.state);
    return true;
  }

  triggerArtillery(targetX = null, freeStrike = false) {
    if (!freeStrike && this.state.abilities.artilleryCd > 0) return false;
    const mults = computeMultipliers(this.state);
    const art1 = this.state.doctrine.art_1 || 0;
    const shellCount = 5 + art1 * 2;

    let cx = targetX;
    if (cx === null || cx === undefined) {
      cx = this.enemies.length > 0 ? this.enemies[0].x + 15 : ENEMY_TRENCH_X - 10;
    }
    cx = clamp(cx, 95, ENEMY_TRENCH_X + 6);

    const secStats = getSectorEnemyStats(this.state.sector);
    let topDps = 12;
    for (const u of UNITS) {
      const lv = this.state.units[u.id] || 0;
      if (lv > 0) {
        const st = getUnitStats(u, lv, mults, this.state);
        if (st.dps > topDps) topDps = st.dps;
      }
    }
    const shellDmg = Math.max(secStats.troopHp * 1.35, topDps * 1.2) * (1 + art1 * 0.4) * mults.abilityPower;

    sound.playArtilleryWhistle();
    this.state.stats.artilleryShells = (this.state.stats.artilleryShells || 0) + shellCount;
    for (let i = 0; i < shellCount; i++) {
      const sx = clamp(cx + randRange(-50, 50), 85, ENEMY_TRENCH_X + 8);
      this.projectiles.push({
        side: "ally",
        kind: "artillery",
        x: sx - 55 - i * 14,
        y: -25 - i * 28,
        tx: sx,
        ty: GROUND_Y,
        vx: 55,
        vy: 195 + randRange(-15, 20),
        dmg: shellDmg,
        splash: 56 * (1 + (this.state.doctrine.art_4 || 0) * 0.2),
        isCrit: Math.random() < mults.critChance,
        fromArtillery: true
      });
    }

    if (!freeStrike) {
      this.state.onboarding.firedFirstArtillery = true;
      this.state.abilities.artilleryCd = 28 * mults.cooldownMult;
      this.state.stats.abilitiesUsed += 1;
      trackDailyProgress(this.state, "abilities", 1);
      trackDailyProgress(this.state, "artillery", 1);
      this.artilleryTargeting = false;
      checkAchievements(this.state);
    }
    return true;
  }

  triggerSupplyDrop(isBonus = false) {
    if (!isBonus && this.state.abilities.supplyCd > 0) return false;
    const mults = computeMultipliers(this.state);
    const bps = getPassiveBondsPerSec(this.state, mults);
    const secStats = getSectorEnemyStats(this.state.sector);
    const reward = Math.max(
      Math.round(secStats.clearBond * (isBonus ? 0.55 : 0.9) * mults.bondGain),
      Math.round(bps * (isBonus ? 14 : 24))
    ) * mults.abilityPower;

    this.parachutes.push({
      x: randRange(130, 320),
      y: 12,
      vy: isBonus ? 30 : 54,
      sway: Math.random() * Math.PI * 2,
      reward: Math.round(reward),
      bonus: isBonus
    });

    if (!isBonus) {
      this.state.abilities.supplyCd = 40 * mults.cooldownMult;
      this.state.stats.abilitiesUsed += 1;
      trackDailyProgress(this.state, "abilities", 1);
      sound.playUpgrade();
      checkAchievements(this.state);
    }
    return true;
  }

  dealDamageToEnemy(enemy, rawDmg, isCrit, mults) {
    if (!enemy || enemy.dead || enemy.hp <= 0) return;
    const dmg = rawDmg * (isCrit ? mults.critMult : 1);
    enemy.hp -= dmg;
    enemy.hitFlash = 0.12;
    if (isCrit) {
      this.addPopup(enemy.x, enemy.y - 20, fmt(dmg) + "!", "#fb923c", true);
    }
    if (enemy.hp <= 0) {
      enemy.dead = true;
      this.onEnemyKilled(enemy, mults);
    }
  }

  dealDamageToBunker(rawDmg, isCrit, mults, fromArtillery = false) {
    if (!this.bunker || this.bunker.hp <= 0) return false;
    let dmg = rawDmg * (isCrit ? mults.critMult : 1);
    if (fromArtillery) dmg *= 0.65;
    if (this.bunker.isBoss) dmg *= mults.bossDmgMult;
    this.bunker.hp = Math.max(0, this.bunker.hp - dmg);
    this.bunker.hitFlash = 0.12;
    if (isCrit) {
      this.addPopup(this.bunker.x - 10, this.bunker.y - 36, fmt(dmg) + "!", "#facc15", true);
    }
    if (this.bunker.hp <= 0) {
      this.onSectorCleared(mults);
      return true;
    }
    return false;
  }

  addBreakthroughCharge(amount) {
    if (this.breakthroughTimer > 0) return;
    this.breakthroughCharge = Math.min(100, this.breakthroughCharge + amount);
    if (this.breakthroughCharge >= 100) {
      this.breakthroughCharge = 0;
      this.breakthroughTimer = 8.0;
      sound.playBreakthroughHorn();
      this.addShake(3.2, 0.28);
      this.showBanner("⚡ BREAKTHROUGH!", "+50% Speed & Fire Rate • +25% Crit • 2x Kill Bonds", "#facc15");
    }
  }

  onEnemyKilled(enemy, mults) {
    const btBondMult = this.breakthroughTimer > 0 ? 2 : 1;
    const reward = Math.max(1, Math.round(enemy.bondValue * mults.bondGain * btBondMult));
    this.state.bonds += reward;
    this.state.totalBondsEarned += reward;
    this.state.stats.totalKills += 1;
    trackDailyProgress(this.state, "kills", 1);
    this.addBreakthroughCharge(4);
    this.addPopup(enemy.x, enemy.y - 16, "+" + fmt(reward) + "★", this.breakthroughTimer > 0 ? "#fde047" : "#facc15", this.breakthroughTimer > 0);
    this.addParticles(enemy.x, enemy.y - 8, 5, "#dc2626", 15, 55, 160, 2);
    sound.playBond();
  }

  onSectorCleared(mults) {
    const clearedSector = this.state.sector;
    const secStats = getSectorEnemyStats(clearedSector);
    const reward = Math.round(secStats.clearBond * mults.bondGain);
    this.state.bonds += reward;
    this.state.totalBondsEarned += reward;
    this.state.stats.sectorsCleared += 1;
    trackDailyProgress(this.state, "sectors", 1);

    // Dramatic rubble & fire burst
    this.spawnExplosion(this.bunker.x, this.bunker.y - 14, 82, true);
    this.addParticles(this.bunker.x, this.bunker.y - 12, 16, "#78716c", 45, 140, 240, 3);
    sound.playVictory();
    this.addPopup(this.bunker.x - 28, this.bunker.y - 46, "+" + fmt(reward) + "★", "#4ade80", true);

    let droppedCrate = false;
    if (secStats.isBoss) {
      this.state.stats.bossesKilled += 1;
      trackDailyProgress(this.state, "bosses", 1);
      crazySdk.happytime();

      const firstTime = !this.state.bossFirstCleared[clearedSector];
      if (firstTime) {
        this.state.bossFirstCleared[clearedSector] = true;
        this.state.crates += 1;
        droppedCrate = true;
      } else if (Math.random() < 0.25 + mults.crateDropBonus) {
        this.state.crates += 1;
        droppedCrate = true;
      }
      if (droppedCrate) {
        this.onEvent("toast", "🎁 Boss Bunker dropped a Supply Crate!");
      }
    }

    this.state.sector += 1;
    if (this.state.sector > this.state.highestSector) this.state.highestSector = this.state.sector;
    if (this.state.sector > this.state.highestSectorThisRun) this.state.highestSectorThisRun = this.state.sector;
    if (this.state.sector > this.state.highestSectorThisDoctrine) this.state.highestSectorThisDoctrine = this.state.sector;

    const nextTheater = getTheaterForSector(this.state.sector);
    if (clearedSector % 15 === 0 && clearedSector <= 90) {
      crazySdk.happytime();
      const theaterNum = clearedSector / 15;
      let bonusLine = `Theater ${theaterNum} Cleared! +${fmt(reward)}★`;
      if (!this.state.theatersCleared[clearedSector]) {
        this.state.theatersCleared[clearedSector] = true;
        const bonusMedals = 15 * theaterNum;
        this.state.crates += 2;
        this.state.medals += bonusMedals;
        bonusLine = `+2 Crates & +${bonusMedals} Medals • Next: ${clearedSector === 90 ? "ENDLESS FRONT" : nextTheater.theater.name}`;
        this.onEvent("toast", `★ Theater ${theaterNum} Liberated! +2 Supply Crates & +${bonusMedals} Medals!`);
      }
      this.showBanner(
        clearedSector === 90 ? "★ CAMPAIGN LIBERATED!" : "★ THEATER LIBERATED!",
        bonusLine,
        "#facc15"
      );
    } else if (secStats.isBoss) {
      this.showBanner("BOSS BUNKER DESTROYED!", `Advancing to Sector ${this.state.sector}`, "#facc15");
    } else {
      this.showBanner(`SECTOR ${clearedSector} CAPTURED`, `Advancing to Sector ${this.state.sector}`, "#e8e4d5");
    }

    if (clearedSector === 5 && this.state.stats.armistices === 0) {
      this.onEvent("toast", "◈ Armistice unlocked in HQ tab! Reset for Command Medals.");
    }
    if (clearedSector === 30 && this.state.stats.doctrineResets === 0) {
      this.onEvent("toast", "✦ War Doctrine unlocked! Choose your specialization.");
    }

    const unlocked = checkAchievements(this.state);
    for (const a of unlocked) {
      this.onEvent("toast", `🏅 Medal Unlocked: ${a.name} (${a.bonus})`);
    }

    this.resetSector(false);
    this.onEvent("sectorCleared", clearedSector);
  }

  getTotalArmyDps() {
    const mults = computeMultipliers(this.state);
    let total = 0;
    for (const u of UNITS) {
      const lv = this.state.units[u.id] || 0;
      if (lv > 0) total += getUnitStats(u, lv, mults, this.state).dps;
    }
    return total;
  }

  update(dt) {
    this.time += dt;
    this.state.stats.playTimeSec += dt;

    if (this.supportShotCd > 0) this.supportShotCd = Math.max(0, this.supportShotCd - dt);
    if (this.pillboxFlash > 0) this.pillboxFlash = Math.max(0, this.pillboxFlash - dt);
    if (this.hospitalPulse > 0) this.hospitalPulse = Math.max(0, this.hospitalPulse - dt);
    if (this.breakthroughTimer > 0) this.breakthroughTimer = Math.max(0, this.breakthroughTimer - dt);

    // Periodic clickable Gold Bonus Parachute Crate
    this.bonusCrateTimer -= dt;
    if (this.bonusCrateTimer <= 0) {
      this.bonusCrateTimer = randRange(28, 42);
      if (this.parachutes.length < 2) {
        this.triggerSupplyDrop(true);
      }
    }

    if (this.sectorBanner) {
      this.sectorBanner.life -= dt;
      if (this.sectorBanner.life <= 0) this.sectorBanner = null;
    }

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeAmp = 0;
    }

    if (this.state.abilities.whistleActive > 0) {
      this.state.abilities.whistleActive = Math.max(0, this.state.abilities.whistleActive - dt);
    }
    if (this.state.abilities.whistleCd > 0) {
      this.state.abilities.whistleCd = Math.max(0, this.state.abilities.whistleCd - dt);
    }
    if (this.state.abilities.artilleryCd > 0) {
      this.state.abilities.artilleryCd = Math.max(0, this.state.abilities.artilleryCd - dt);
    }
    if (this.state.abilities.supplyCd > 0) {
      this.state.abilities.supplyCd = Math.max(0, this.state.abilities.supplyCd - dt);
    }

    const mults = computeMultipliers(this.state);

    const bps = getPassiveBondsPerSec(this.state, mults);
    this.passiveAccum += bps * dt;
    if (this.passiveAccum >= 1) {
      const whole = Math.floor(this.passiveAccum);
      this.passiveAccum -= whole;
      this.state.bonds += whole;
      this.state.totalBondsEarned += whole;
    }

    const art5 = this.state.doctrine.art_5 || 0;
    if (art5 > 0) {
      this.railwayTimer -= dt;
      if (this.railwayTimer <= 0) {
        this.railwayTimer = Math.max(8, 20 - (art5 - 1) * 3);
        this.triggerArtillery(null, true);
      }
    }

    for (const u of UNITS) {
      const lv = this.state.units[u.id] || 0;
      if (lv <= 0) continue;
      const stats = getUnitStats(u, lv, mults, this.state);
      this.spawnTimers[u.id] = (this.spawnTimers[u.id] || 0) + dt;
      if (this.spawnTimers[u.id] >= stats.spawnTime) {
        this.spawnTimers[u.id] -= stats.spawnTime;
        this.spawnAlly(u, 0);
        if (u.kind === "infantry" && (this.state.doctrine.inf_1 || 0) > 0) {
          if (Math.random() < (this.state.doctrine.inf_1 * 0.18)) {
            this.spawnAlly(u, -8);
            this.addPopup(ALLY_TRENCH_X + 20, GROUND_Y - 26, "SQUAD!", "#4ade80", false);
          }
        }
        if (u.kind === "armor" && (this.state.doctrine.arm_5 || 0) > 0) {
          if (Math.random() < 0.2 * this.state.doctrine.arm_5) {
            this.spawnAlly(u, -12);
          }
        }
      }
    }

    const secStats = getSectorEnemyStats(this.state.sector);
    const waveGap = secStats.modifier?.id === "rapid_wave" ? 1.85 : 2.35;
    this.enemySpawnTimer -= dt;
    if (this.enemySpawnTimer <= 0) {
      this.enemySpawnTimer = Math.max(1.1, waveGap - Math.min(0.8, this.state.sector * 0.008));
      this.spawnEnemy();
    }

    const pillLv = this.state.trench.pillbox || 0;
    if (pillLv > 0 && this.enemies.length > 0) {
      this.pillboxTimer -= dt;
      if (this.pillboxTimer <= 0) {
        this.pillboxTimer = Math.max(0.18, 1 / (1 + pillLv * 0.08));
        const target = this.enemies.reduce((best, e) => (!best || e.x < best.x ? e : best), null);
        if (target && target.x < 340) {
          const dmg = 22 * Math.pow(1.2, pillLv - 1) * mults.allDmg;
          this.projectiles.push({
            side: "ally",
            kind: "tracer",
            x: ALLY_TRENCH_X + 10,
            y: GROUND_Y - 16,
            vx: 310,
            vy: (target.y - (GROUND_Y - 16)) * 0.3,
            dmg,
            splash: 0,
            isCrit: Math.random() < mults.critChance
          });
          this.pillboxFlash = 0.09;
          this.addParticles(ALLY_TRENCH_X + 13, GROUND_Y - 18, 3, "#fef08a", 20, 48, 12, 2);
          sound.playMachineGun();
        }
      }
    }

    const hospLv = this.state.trench.hospital || 0;
    if (hospLv > 0 && this.allies.length > 0) {
      this.hospitalTimer += dt;
      const healInterval = Math.max(1.5, 5 / (1 + (this.state.doctrine.inf_3 || 0)));
      if (this.hospitalTimer >= healInterval) {
        this.hospitalTimer = 0;
        this.hospitalPulse = 0.55;
        const pct = Math.min(0.45, hospLv * 0.025 * (1 + (this.state.doctrine.inf_3 || 0)));
        let healedAny = false;
        for (const a of this.allies) {
          if (a.hp < a.maxHp) {
            a.hp = Math.min(a.maxHp, a.hp + a.maxHp * pct);
            this.addParticles(a.x, a.y - 12, 3, "#4ade80", 10, 28, -24, 2);
            healedAny = true;
          }
        }
        if (healedAny) this.addPopup(ALLY_TRENCH_X - 20, GROUND_Y - 28, "+HEAL", "#4ade80", false);
      }
    }

    const tanks = this.allies.filter(a => a.kind === "armor");
    const arm2 = this.state.doctrine.arm_2 || 0;
    const arm4 = this.state.doctrine.arm_4 || 0;
    if (arm4 > 0) {
      for (const t of tanks) {
        t.hp = Math.min(t.maxHp, t.hp + t.maxHp * 0.04 * arm4 * dt);
      }
    }

    for (let i = this.allies.length - 1; i >= 0; i--) {
      const a = this.allies[i];
      if (a.hitFlash > 0) a.hitFlash -= dt;
      if (a.recoil > 0) a.recoil = Math.max(0, a.recoil - dt * 14);

      a.shielded = arm2 > 0 && a.kind !== "air" && tanks.some(t => Math.abs(t.x - a.x) <= 52);

      if (a.kind === "air") {
        a.x += a.speed * dt;
        a.fireCd -= dt;
        if (a.fireCd <= 0 && a.x > 95 && a.x < ENEMY_TRENCH_X + 10) {
          a.fireCd = 1 / a.fireRate;
          const art3 = this.state.doctrine.art_3 || 0;
          const isCrit = Math.random() < (mults.critChance + art3 * 0.25);
          this.projectiles.push({
            side: "ally",
            kind: "bomb",
            x: a.x,
            y: a.y + 6,
            vx: 26,
            vy: 45,
            gravity: 220,
            dmg: a.dmg * (1 + art3 * 0.5),
            splash: a.splash * (1 + (this.state.doctrine.art_4 || 0) * 0.2),
            isCrit
          });
        }
        if (a.x > FIELD_W + 40) this.allies.splice(i, 1);
        continue;
      }

      let target = null;
      let minDist = Infinity;
      for (const e of this.enemies) {
        const d = e.x - a.x;
        if (d >= -10 && d < minDist) {
          minDist = d;
          target = e;
        }
      }
      const distToBunker = this.bunker.x - 16 - a.x;
      const inRange = (target && minDist <= a.range) || distToBunker <= a.range;

      const btActive = this.breakthroughTimer > 0;
      const btMult = btActive ? 1.5 : 1;
      if (!inRange) {
        a.x += a.speed * btMult * dt;
        a.anim += dt * 8 * btMult;
        a.moving = true;
      } else {
        a.moving = false;
        a.fireCd -= dt * btMult;
        if (a.fireCd <= 0) {
          a.fireCd = 1 / a.fireRate;
          a.recoil = a.kind === "armor" ? 3.5 : 2;
          const tx = target && minDist <= a.range ? target.x : this.bunker.x - 10;
          const ty = target && minDist <= a.range ? target.y - 6 : this.bunker.y - 12;
          const art3 = a.id === "mortar" ? (this.state.doctrine.art_3 || 0) : 0;
          const isCrit = Math.random() < (mults.critChance + a.bonusCrit + art3 * 0.25 + (btActive ? 0.25 : 0));
          const dmg = a.dmg * (1 + art3 * 0.5);
          const splash = a.splash * (1 + (this.state.doctrine.art_4 || 0) * 0.2);

          if (a.projectile === "flame") {
            this.addParticles(a.x + 12, a.y - 10, 6, "#f97316", 40, 95, -15, 3);
            this.addParticles(a.x + 16, a.y - 10, 4, "#fde047", 35, 80, -10, 2);
            let hitAny = false;
            for (const e of this.enemies) {
              if (e.x >= a.x - 4 && e.x <= a.x + a.range + 12) {
                this.dealDamageToEnemy(e, dmg, isCrit, mults);
                hitAny = true;
              }
            }
            if (distToBunker <= a.range + 10) {
              if (this.dealDamageToBunker(dmg, isCrit, mults)) return;
              hitAny = true;
            }
            if (hitAny) sound.playShot();
          } else if (a.projectile === "grenade" || a.projectile === "mortar") {
            const flight = a.projectile === "mortar" ? 0.9 : 0.55;
            const g = a.projectile === "mortar" ? 310 : 260;
            const vx = (tx - a.x) / flight;
            const vy = ((ty - (a.y - 12)) - 0.5 * g * flight * flight) / flight;
            this.projectiles.push({
              side: "ally",
              kind: a.projectile,
              golden: !!(a.isAce || btActive),
              x: a.x + 6,
              y: a.y - 12,
              vx, vy, gravity: g,
              dmg, splash, isCrit
            });
            sound.playShot();
          } else {
            this.projectiles.push({
              side: "ally",
              kind: a.projectile,
              x: a.x + (a.kind === "armor" ? 18 : 9),
              y: a.y - (a.kind === "armor" ? 15 : 11),
              vx: a.projectile === "shell" ? 240 : 320,
              vy: 0,
              dmg, splash, isCrit
            });
            if (a.projectile === "tracer") sound.playMachineGun();
            else sound.playShot();
            if (a.kind === "armor") {
              this.addParticles(a.x + 18, a.y - 16, 5, "#d6d3d1", 12, 42, -15, 2.5);
            }
            this.addParticles(a.x + (a.kind === "armor" ? 18 : 10), a.y - (a.kind === "armor" ? 15 : 11), 2, "#fef08a", 15, 45, 20, 2);
          }
        }
      }
    }

    const wireLv = this.state.trench.barbed_wire || 0;
    const wireSlow = wireLv > 0 ? (1 - Math.min(0.6, 0.12 + wireLv * 0.015)) : 1;
    const wireDps = wireLv * 18 * mults.allDmg;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead || e.hp <= 0) {
        this.enemies.splice(i, 1);
        continue;
      }
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.recoil > 0) e.recoil = Math.max(0, e.recoil - dt * 14);

      let moveSpeed = e.speed;
      if (wireLv > 0 && e.x < ALLY_TRENCH_X + 75) {
        moveSpeed *= wireSlow;
        e.hp -= wireDps * dt;
        if (Math.random() < 0.14) {
          this.addParticles(e.x, GROUND_Y - 4, 1, "#fde047", 12, 35, 90, 1.5);
        }
        if (e.hp <= 0 && !e.dead) {
          e.dead = true;
          this.onEnemyKilled(e, mults);
          this.enemies.splice(i, 1);
          continue;
        }
      }

      let target = null;
      let minDist = Infinity;
      for (const a of this.allies) {
        if (a.kind === "air") continue;
        const d = e.x - a.x;
        if (d >= -10 && d < minDist) {
          minDist = d;
          target = a;
        }
      }

      if (target && minDist <= e.range) {
        e.moving = false;
        e.fireCd -= dt;
        if (e.fireCd <= 0) {
          e.fireCd = 1 / e.fireRate;
          e.recoil = 2;
          if (e.type === "flamer") {
            this.addParticles(e.x - 10, e.y - 10, 4, "#f97316", 20, 60, -10, 2.5);
          }
          this.projectiles.push({
            side: "enemy",
            kind: e.type === "tank" ? "shell" : "bullet",
            x: e.x - 9,
            y: e.y - 11,
            vx: -260,
            vy: 0,
            dmg: e.dmg
          });
        }
      } else if (e.x > ALLY_TRENCH_X + 26) {
        e.moving = true;
        e.anim += dt * 7.5;
        e.x -= moveSpeed * dt;
      }
    }

    // Progressive Enemy Bunker Damage Particles (smoke < 45%, flames < 20%)
    if (this.bunker && this.bunker.hp > 0) {
      if (this.bunker.isBoss) {
        this.bossStallSec += dt;
        // Telegraphed Boss Siege Attack (pulsing red reticle for 1.2s -> heavy blast!)
        if (this.bossTelegraph) {
          this.bossTelegraph.timer -= dt;
          if (this.bossTelegraph.timer <= 0) {
            const tx = this.bossTelegraph.x;
            this.bossTelegraph = null;
            this.spawnExplosion(tx, GROUND_Y, 54, true);
            this.addPopup(tx, GROUND_Y - 32, "BOSS BLAST!", "#f87171", true);
            const blastDmg = secStats.troopDmg * 2.6;
            for (let ai = this.allies.length - 1; ai >= 0; ai--) {
              const a = this.allies[ai];
              if (a.kind === "air") continue;
              if (Math.abs(a.x - tx) <= 46) {
                const shieldMult = a.shielded ? Math.max(0.3, 1 - 0.2 * arm2) : 1;
                a.hp -= blastDmg * shieldMult;
                a.hitFlash = 0.14;
                if (a.hp <= 0) {
                  this.addParticles(a.x, a.y - 8, 4, "#9ca3af", 10, 40, 150, 2);
                  this.allies.splice(ai, 1);
                }
              }
            }
          }
        } else {
          this.bossSpecialCd -= dt;
          if (this.bossSpecialCd <= 0) {
            this.bossSpecialCd = 7.5;
            const groundAllies = this.allies.filter(a => a.kind !== "air");
            if (groundAllies.length > 0) {
              const lead = groundAllies.reduce((best, a) => (a.x > best.x ? a : best), groundAllies[0]);
              this.bossTelegraph = { x: clamp(lead.x, ALLY_TRENCH_X + 35, ENEMY_TRENCH_X - 45), timer: 1.2, maxTimer: 1.2 };
              sound.playArtilleryWhistle();
            }
          }
        }
      } else {
        this.bossStallSec = 0;
        this.bossTelegraph = null;
      }
      const hpRatio = this.bunker.hp / this.bunker.maxHp;
      if (hpRatio < 0.45 && Math.random() < 0.22) {
        this.addParticles(this.bunker.x + randRange(-14, 14), GROUND_Y - (this.bunker.isBoss ? 30 : 18), 1, "#57534e", 6, 18, -32, 3);
      }
      if (hpRatio < 0.2 && Math.random() < 0.35) {
        this.addParticles(this.bunker.x + randRange(-14, 12), GROUND_Y - (this.bunker.isBoss ? 22 : 12), 1, "#f97316", 8, 22, -45, 2.5);
      }

      if (this.bunker.hitFlash > 0) this.bunker.hitFlash -= dt;
      if (this.bunker.recoil > 0) this.bunker.recoil = Math.max(0, this.bunker.recoil - dt * 12);
      this.bunker.fireTimer -= dt;
      if (this.bunker.fireTimer <= 0 && this.allies.length > 0) {
        this.bunker.fireTimer = this.bunker.isBoss ? 1.45 : 2.3;
        const groundAllies = this.allies.filter(a => a.kind !== "air");
        if (groundAllies.length > 0) {
          const lead = groundAllies.reduce((best, a) => (a.x > best.x ? a : best), groundAllies[0]);
          if (this.bunker.x - lead.x < 260) {
            this.bunker.recoil = 3;
            this.projectiles.push({
              side: "enemy",
              kind: this.bunker.isBoss ? "shell" : "bullet",
              x: this.bunker.x - 16,
              y: this.bunker.y - 18,
              vx: -230,
              vy: 0,
              dmg: secStats.troopDmg * (this.bunker.isBoss ? 2.0 : 1.15)
            });
          }
        }
      }
    }

    while (this.projectiles.length > MAX_PROJECTILES) this.projectiles.shift();
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (!p) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.gravity) p.vy += p.gravity * dt;

      if (p.kind === "grenade" || p.kind === "mortar" || p.kind === "bomb" || p.kind === "artillery") {
        if (p.y >= GROUND_Y) {
          const radius = p.splash || 42;
          this.spawnExplosion(p.x, GROUND_Y, radius, p.kind === "artillery" || p.kind === "bomb");
          for (const e of this.enemies) {
            if (Math.abs(e.x - p.x) <= radius) {
              this.dealDamageToEnemy(e, p.dmg, p.isCrit, mults);
            }
          }
          if (Math.abs(this.bunker.x - p.x) <= radius + 16) {
            if (this.dealDamageToBunker(p.dmg, p.isCrit, mults, !!p.fromArtillery)) break;
          }
          const art2 = this.state.doctrine.art_2 || 0;
          if (p.fromArtillery && art2 > 0) {
            if (this.burnZones.length >= MAX_BURNZONES) this.burnZones.shift();
            this.burnZones.push({
              x: p.x,
              r: 34,
              dps: p.dmg * 0.28 * art2,
              life: 8
            });
          }
          this.projectiles.splice(i, 1);
          continue;
        }
      } else if (p.side === "ally") {
        let hit = false;
        for (const e of this.enemies) {
          if (Math.abs(e.x - p.x) <= 10) {
            if (p.splash > 0) {
              this.spawnExplosion(p.x, GROUND_Y - 4, p.splash, false);
              for (const oe of this.enemies) {
                if (Math.abs(oe.x - p.x) <= p.splash) this.dealDamageToEnemy(oe, p.dmg, p.isCrit, mults);
              }
            } else {
              this.dealDamageToEnemy(e, p.dmg, p.isCrit, mults);
            }
            hit = true;
            break;
          }
        }
        if (!hit && p.x >= this.bunker.x - 16) {
          if (p.splash > 0) this.spawnExplosion(p.x, GROUND_Y - 6, p.splash, false);
          if (this.dealDamageToBunker(p.dmg, p.isCrit, mults, false)) break;
          hit = true;
        }
        if (hit || p.x > FIELD_W + 20) {
          this.projectiles.splice(i, 1);
          continue;
        }
      } else {
        let hit = false;
        for (let ai = this.allies.length - 1; ai >= 0; ai--) {
          const a = this.allies[ai];
          if (a.kind === "air") continue;
          if (Math.abs(a.x - p.x) <= 10) {
            const shieldMult = a.shielded ? Math.max(0.3, 1 - 0.2 * arm2) : 1;
            a.hp -= p.dmg * shieldMult;
            a.hitFlash = 0.12;
            if (a.hp <= 0) {
              const reviveChance = hospLv > 0
                ? Math.min(0.65, (0.05 + hospLv * 0.012) * (1 + (this.state.doctrine.inf_3 || 0)))
                : 0;
              if (reviveChance > 0 && Math.random() < reviveChance) {
                a.hp = a.maxHp * 0.75;
                a.x = ALLY_TRENCH_X + 10;
                this.addPopup(a.x, a.y - 20, "REVIVED!", "#4ade80", false);
              } else {
                this.addParticles(a.x, a.y - 8, 4, "#9ca3af", 10, 40, 150, 2);
                this.allies.splice(ai, 1);
              }
            }
            hit = true;
            break;
          }
        }
        if (hit || p.x < ALLY_TRENCH_X - 10) {
          this.projectiles.splice(i, 1);
          continue;
        }
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].hp <= 0) this.enemies.splice(i, 1);
    }

    for (let i = this.burnZones.length - 1; i >= 0; i--) {
      const bz = this.burnZones[i];
      bz.life -= dt;
      if (Math.random() < 0.35) {
        this.addParticles(bz.x + randRange(-bz.r * 0.6, bz.r * 0.6), GROUND_Y - 2, 1, "#f97316", 8, 25, -35, 2);
      }
      for (const e of this.enemies) {
        if (e.dead || e.hp <= 0) continue;
        if (Math.abs(e.x - bz.x) <= bz.r) {
          e.hp -= bz.dps * dt;
          if (e.hp <= 0) {
            e.dead = true;
            this.onEnemyKilled(e, mults);
          }
        }
      }
      if (bz.life <= 0) this.burnZones.splice(i, 1);
    }
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].dead || this.enemies[i].hp <= 0) this.enemies.splice(i, 1);
    }

    for (let i = this.parachutes.length - 1; i >= 0; i--) {
      const c = this.parachutes[i];
      c.sway += dt * 3;
      c.y += c.vy * dt;
      c.x += Math.sin(c.sway) * 14 * dt;
      if (c.y >= GROUND_Y - 6) {
        this.state.bonds += c.reward;
        this.state.totalBondsEarned += c.reward;
        sound.playBond();
        this.addPopup(c.x, GROUND_Y - 24, "SUPPLY +" + fmt(c.reward) + "★", "#fde047", true);
        this.addParticles(c.x, GROUND_Y - 4, 10, "#fde047", 20, 75, 140, 2);
        this.parachutes.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (!pt.ring) {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += (pt.gravity || 0) * dt;
      }
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      pop.y -= 22 * dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }
  }
}
