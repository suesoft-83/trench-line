// Game state, economy math, multipliers, prestige, dailies, achievements & persistence

import {
  UNITS, TRENCH_UPGRADES, COMMANDERS, HQ_UPGRADES, DOCTRINE_BRANCHES,
  DAILY_ORDER_TEMPLATES, LOGIN_CALENDAR, ACHIEVEMENTS,
  getMasteryMultiplier, getTheaterForSector
} from "./data.js";
import { getLocalDateKey, hashString } from "./utils.js";

export const SAVE_KEY = "trench_line_save_v1";

export function createInitialState() {
  const units = {};
  for (const u of UNITS) units[u.id] = u.id === "rifleman" ? 1 : 0;

  const trench = {};
  for (const t of TRENCH_UPGRADES) trench[t.id] = 0;

  const hq = {};
  for (const h of HQ_UPGRADES) hq[h.id] = 0;

  const doctrine = {};
  for (const b of DOCTRINE_BRANCHES) {
    for (const n of b.nodes) doctrine[n.id] = 0;
  }

  return {
    version: 1,
    bonds: 25,
    totalBondsEarned: 25,
    medals: 0,
    stars: 0,
    crates: 0,
    sector: 1,
    highestSector: 1,
    highestSectorThisRun: 1,
    highestSectorThisDoctrine: 1,
    buyQty: 1, // 1, 10, 25, "max"
    muted: false,
    boost2xUntil: 0, // epoch ms
    freeDailyCrateDate: "",
    lastSavedAt: Date.now(),

    units,
    trench,
    hq,
    doctrine,

    officers: {}, // id -> { level: 1..10, shards: number }
    roster: [null, null, null, null],

    abilities: {
      whistleCd: 0,
      whistleActive: 0,
      artilleryCd: 0,
      supplyCd: 0
    },

    daily: {
      date: "",
      orders: [] // { id, type, target, progress, claimed, title, desc, reward }
    },

    login: {
      lastClaimDate: "",
      streakDay: 0, // 0..6 (next day index to claim)
      totalClaimed: 0
    },

    achievements: {}, // id -> true
    bossFirstCleared: {}, // sector -> true

    stats: {
      totalKills: 0,
      bossesKilled: 0,
      sectorsCleared: 0,
      armistices: 0,
      doctrineResets: 0,
      cratesOpened: 0,
      abilitiesUsed: 0,
      playTimeSec: 0
    }
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw);
    return mergeState(parsed);
  } catch {
    return createInitialState();
  }
}

export function mergeState(parsed) {
  const base = createInitialState();
  if (!parsed || typeof parsed !== "object") return base;
  const s = {
    ...base,
    ...parsed,
    units: { ...base.units, ...(parsed.units || {}) },
    trench: { ...base.trench, ...(parsed.trench || {}) },
    hq: { ...base.hq, ...(parsed.hq || {}) },
    doctrine: { ...base.doctrine, ...(parsed.doctrine || {}) },
    officers: { ...(parsed.officers || {}) },
    roster: Array.isArray(parsed.roster) ? parsed.roster.slice(0, 4) : base.roster,
    abilities: { ...base.abilities, ...(parsed.abilities || {}) },
    daily: { ...base.daily, ...(parsed.daily || {}) },
    login: { ...base.login, ...(parsed.login || {}) },
    achievements: { ...(parsed.achievements || {}) },
    bossFirstCleared: { ...(parsed.bossFirstCleared || {}) },
    stats: { ...base.stats, ...(parsed.stats || {}) }
  };
  while (s.roster.length < 4) s.roster.push(null);
  if ((s.units.rifleman || 0) < 1) s.units.rifleman = 1;
  return s;
}

export function saveState(state) {
  state.lastSavedAt = Date.now();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function exportSaveString(state) {
  state.lastSavedAt = Date.now();
  const json = JSON.stringify(state);
  return btoa(unescape(encodeURIComponent(json)));
}

export function importSaveString(str) {
  const json = decodeURIComponent(escape(atob(str.trim())));
  const parsed = JSON.parse(json);
  if (!parsed || typeof parsed !== "object" || typeof parsed.sector !== "number") {
    throw new Error("Invalid save data");
  }
  return mergeState(parsed);
}

// Roster slots unlocked: Slot 0 always, Slot 1 at Sector 5 or 1 Armistice, Slot 2 at Sector 15, Slot 3 at Sector 30
export function getUnlockedRosterSlots(state) {
  let slots = 1;
  if (state.highestSector >= 5 || state.stats.armistices >= 1) slots = 2;
  if (state.highestSector >= 15) slots = 3;
  if (state.highestSector >= 30 || state.stats.doctrineResets >= 1) slots = 4;
  return slots;
}

export function getOfficerValue(officerDef, level) {
  return officerDef.baseVal + officerDef.perLevel * Math.max(0, level - 1);
}

export function getShardsForNextLevel(level) {
  return Math.floor(2 + level * 1.5);
}

// Aggregate all active multipliers from HQ, Doctrine, Officers, Trench, Achievements, 2x Boost
export function computeMultipliers(state) {
  const hq = state.hq;
  const doc = state.doctrine;
  const tr = state.trench;

  // Equipped officer bonuses
  const off = {
    infantryDmg: 0,
    bondGain: 0,
    allHp: 0,
    spawnSpeed: 0,
    artilleryDmg: 0,
    armorPower: 0,
    critChance: 0,
    offlineBonus: 0,
    allDmg: 0,
    abilityPower: 0,
    medalGain: 0,
    bossSlayer: 0
  };

  const unlockedSlots = getUnlockedRosterSlots(state);
  for (let i = 0; i < unlockedSlots; i++) {
    const id = state.roster[i];
    if (!id || !state.officers[id]) continue;
    const def = COMMANDERS.find(c => c.id === id);
    if (!def) continue;
    const val = getOfficerValue(def, state.officers[id].level);
    off[def.stat] = (off[def.stat] || 0) + val;
  }

  // Achievement bonuses
  let achDmg = 0;
  let achBonds = 0;
  let achMedals = 0;
  for (const a of ACHIEVEMENTS) {
    if (!state.achievements[a.id]) continue;
    const m = a.bonus.match(/\+(\d+)%/);
    const pct = m ? Number(m[1]) / 100 : 0.05;
    if (a.bonus.includes("Dmg")) achDmg += pct;
    else if (a.bonus.includes("Bonds")) achBonds += pct;
    else if (a.bonus.includes("Medals")) achMedals += pct;
  }

  const boost2x = Date.now() < state.boost2xUntil ? 2 : 1;
  const whistleActive = state.abilities.whistleActive > 0;
  const whistleFireBonus = whistleActive ? (1 + (doc.inf_2 || 0) * 0.35 + off.abilityPower * 0.5) : 0;
  const whistleMoveBonus = whistleActive ? (0.85 + off.abilityPower * 0.25) : 0;

  const allDmg =
    (1 + (hq.hq_dmg || 0) * 0.25) *
    (1 + (doc.art_4 || 0) * 0.35) *
    (1 + off.allDmg + off.medalGain * 0.5) *
    (1 + achDmg);

  const allHp =
    (1 + (hq.hq_hp || 0) * 0.25) *
    (1 + (doc.arm_1 || 0) * 0.30) *
    (1 + off.allHp);

  const infantryDmg = allDmg * (1 + off.infantryDmg) * (1 + (doc.inf_4 || 0) * 0.25);
  const armorDmg = allDmg * (1 + off.armorPower);
  const armorHp = allHp * (1 + off.armorPower) * (1 + (doc.arm_1 || 0) * 0.60);
  const artilleryDmg = allDmg * (1 + off.artilleryDmg) * (1 + (doc.art_1 || 0) * 0.40);

  const fireRate =
    (1 + (tr.ammo_depot || 0) * 0.06) *
    (1 + whistleFireBonus);

  const spawnSpeed =
    (1 + (hq.hq_spawn || 0) * 0.12) *
    (1 + off.spawnSpeed);

  const bondGain =
    (1 + (hq.hq_bonds || 0) * 0.25) *
    (1 + (doc.inf_5 || 0) * 0.50) *
    (1 + off.bondGain + off.bossSlayer * 0.5) *
    (1 + achBonds) *
    boost2x;

  const medalGain =
    (1 + (doc.inf_5 || 0) * 0.50) *
    (1 + off.medalGain) *
    (1 + achMedals);

  const bossDmgMult = (1 + off.bossSlayer) * (1 + (doc.arm_5 || 0) * 1.0);

  const critChance = Math.min(
    0.85,
    0.05 + (hq.hq_crit || 0) * 0.03 + (tr.intel_bunker || 0) * 0.012 + off.critChance
  );
  const critMult = 2.0 + (hq.hq_crit || 0) * 0.25;

  const costDiscount = Math.max(0.55, 1 - (hq.hq_discount || 0) * 0.04);
  const cooldownMult = Math.max(0.35, (1 - (hq.hq_cooldown || 0) * 0.08) / (1 + off.abilityPower * 0.25));

  const offlineCapHours = 8 + (hq.hq_offline || 0) * 2;
  const offlineRate =
    (0.55 + (hq.hq_offline || 0) * 0.15 + (tr.supply_train || 0) * 0.05) *
    (1 + off.offlineBonus);

  const crateDropBonus = (tr.intel_bunker || 0) * 0.02;

  return {
    allDmg, allHp, infantryDmg, armorDmg, armorHp, artilleryDmg,
    fireRate, spawnSpeed, bondGain, medalGain, bossDmgMult,
    critChance, critMult, costDiscount, cooldownMult,
    offlineCapHours, offlineRate, crateDropBonus,
    whistleMoveBonus, boost2x, abilityPower: 1 + off.abilityPower
  };
}

// Geometric series cost calculation for buying N levels
export function calcBatchCost(baseCost, growth, currentLevel, count, discount = 1) {
  if (count <= 0) return 0;
  const first = baseCost * Math.pow(growth, currentLevel) * discount;
  if (count === 1) return Math.ceil(first);
  const sum = first * (Math.pow(growth, count) - 1) / (growth - 1);
  return Math.ceil(sum);
}

export function calcMaxAffordable(baseCost, growth, currentLevel, budget, discount = 1, maxCap = Infinity) {
  const remaining = Math.max(0, maxCap - currentLevel);
  if (remaining <= 0) return { count: 0, cost: 0 };
  const first = baseCost * Math.pow(growth, currentLevel) * discount;
  if (budget < Math.ceil(first)) return { count: 0, cost: Math.ceil(first) };
  const raw = Math.floor(Math.log((budget * (growth - 1)) / first + 1) / Math.log(growth));
  let count = Math.max(1, Math.min(remaining, raw));
  while (count > 1 && calcBatchCost(baseCost, growth, currentLevel, count, discount) > budget) {
    count--;
  }
  return { count, cost: calcBatchCost(baseCost, growth, currentLevel, count, discount) };
}

export function getUnitStats(unitDef, level, mults, state) {
  if (level <= 0) {
    return { dmg: unitDef.baseDmg, hp: unitDef.baseHp, dps: unitDef.baseDmg * unitDef.fireRate, spawnTime: unitDef.spawnTime };
  }
  const mastery = getMasteryMultiplier(level);
  const linearScale = 1 + (level - 1) * 0.22;
  const expScale = Math.pow(1.032, level - 1);
  const levelPower = linearScale * expScale * mastery;

  let dmgMult = mults.allDmg;
  let hpMult = mults.allHp;
  let unitFire = unitDef.fireRate * mults.fireRate;
  let unitSpawn = unitDef.spawnTime / mults.spawnSpeed;
  let unitSpeed = unitDef.speed * (1 + mults.whistleMoveBonus);

  if (unitDef.kind === "infantry") {
    dmgMult = mults.infantryDmg;
    const inf4 = state.doctrine.inf_4 || 0;
    unitFire *= (1 + inf4 * 0.25);
    unitSpeed *= (1 + inf4 * 0.25);
  } else if (unitDef.kind === "armor") {
    dmgMult = mults.armorDmg;
    hpMult = mults.armorHp;
    const arm3 = state.doctrine.arm_3 || 0;
    unitFire *= (1 + arm3 * 0.25);
    unitSpeed *= (1 + arm3 * 0.25);
    unitSpawn /= (1 + arm3 * 0.25);
  } else if (unitDef.kind === "artillery" || unitDef.kind === "air") {
    dmgMult = mults.artilleryDmg;
  }

  const dmg = unitDef.baseDmg * levelPower * dmgMult;
  const hp = unitDef.baseHp * (1 + (level - 1) * 0.18) * Math.pow(1.024, level - 1) * Math.sqrt(mastery) * hpMult;
  return {
    dmg,
    hp,
    fireRate: unitFire,
    dps: dmg * unitFire,
    spawnTime: Math.max(0.45, unitSpawn),
    speed: unitSpeed,
    mastery
  };
}

// Passive War Bonds / sec (Supply Train + baseline sector income)
export function getPassiveBondsPerSec(state, mults) {
  const trLv = state.trench.supply_train || 0;
  const sectorBase = 2.5 * Math.pow(1.33, state.sector - 1);
  const trainBase = trLv > 0 ? (4 * trLv * Math.pow(1.16, trLv - 1) + sectorBase * 0.35 * trLv) : 0;
  // Also factor active unit power lightly for offline estimate
  return (trainBase + sectorBase * 0.15) * mults.bondGain;
}

export function getSectorEnemyStats(sector) {
  const { endless, modifier } = getTheaterForSector(sector);
  const isBoss = sector % 5 === 0;
  const hpScale = Math.pow(1.42, sector - 1);
  const dmgScale = Math.pow(1.34, sector - 1);
  const bondScale = Math.pow(1.36, sector - 1);

  const modHp = modifier ? modifier.hpMult : 1;
  const modDmg = modifier ? modifier.dmgMult : 1;
  const modBond = modifier ? modifier.bondMult : 1;

  const bunkerHp = Math.round(135 * hpScale * (isBoss ? 2.8 : 1) * modHp);
  const troopHp = Math.round(20 * hpScale * modHp);
  const troopDmg = Math.round(4.5 * dmgScale * modDmg);
  const killBond = Math.max(2, Math.round(6 * bondScale * modBond));
  const clearBond = Math.round(42 * bondScale * (isBoss ? 3.2 : 1) * modBond);

  return { isBoss, endless, modifier, bunkerHp, troopHp, troopDmg, killBond, clearBond };
}

// Prestige Layer 1: Armistice Command Medals
export function getPendingMedals(state) {
  if (state.highestSectorThisRun < 5) return 0;
  const mults = computeMultipliers(state);
  const raw = Math.pow(state.highestSectorThisRun - 4, 1.38) * 3;
  return Math.max(1, Math.floor(raw * mults.medalGain));
}

export function performArmistice(state, doubleMedals = false) {
  const earned = getPendingMedals(state) * (doubleMedals ? 2 : 1);
  if (earned <= 0) return 0;

  state.medals += earned;
  state.stats.armistices += 1;

  // Reset run progress
  for (const u of UNITS) state.units[u.id] = u.id === "rifleman" ? 1 : 0;
  for (const t of TRENCH_UPGRADES) state.trench[t.id] = 0;

  const startSkip = Math.min(Math.max(1, state.highestSector - 2), 1 + (state.hq.hq_skip || 0) * 2);
  state.sector = startSkip;
  state.highestSectorThisRun = startSkip;

  const startBondsLv = state.hq.hq_start_bonds || 0;
  const startBonds = 25 + (startBondsLv > 0 ? Math.round(120 * Math.pow(2.4, startBondsLv - 1)) : 0);
  state.bonds = startBonds;

  state.abilities.whistleCd = 0;
  state.abilities.whistleActive = 0;
  state.abilities.artilleryCd = 0;
  state.abilities.supplyCd = 0;

  checkAchievements(state);
  saveState(state);
  return earned;
}

// Prestige Layer 2: War Doctrine (unlocks after Sector 30)
export function isDoctrineUnlocked(state) {
  return state.highestSector >= 31 || state.stats.doctrineResets >= 1;
}

export function getPendingDoctrineStars(state) {
  if (state.highestSectorThisDoctrine < 31) return 0;
  return Math.max(3, Math.floor(Math.pow(state.highestSectorThisDoctrine - 29, 1.25) * 1.4));
}

export function performDoctrineReset(state) {
  const earned = getPendingDoctrineStars(state);
  if (earned <= 0) return 0;

  state.stars += earned;
  state.stats.doctrineResets += 1;
  state.medals = 0;

  for (const h of HQ_UPGRADES) state.hq[h.id] = 0;
  for (const u of UNITS) state.units[u.id] = u.id === "rifleman" ? 1 : 0;
  for (const t of TRENCH_UPGRADES) state.trench[t.id] = 0;

  state.sector = 1;
  state.highestSectorThisRun = 1;
  state.highestSectorThisDoctrine = 1;
  state.bonds = 50;

  checkAchievements(state);
  saveState(state);
  return earned;
}

// Supply Crate Opening
export function openSupplyCrate(state) {
  if (state.crates <= 0) return null;
  state.crates -= 1;
  state.stats.cratesOpened += 1;

  // Rarity roll: Common 55%, Rare 28%, Epic 12%, Legendary 5%
  const r = Math.random();
  let rarity = "common";
  if (r > 0.95) rarity = "legendary";
  else if (r > 0.83) rarity = "epic";
  else if (r > 0.55) rarity = "rare";

  const pool = COMMANDERS.filter(c => c.rarity === rarity);
  const picked = pool[Math.floor(Math.random() * pool.length)];

  let isNew = false;
  let leveledUp = false;
  let overflowMedals = 0;

  if (!state.officers[picked.id]) {
    state.officers[picked.id] = { level: 1, shards: 0 };
    isNew = true;
    // Auto-equip if an unlocked slot is empty
    const slots = getUnlockedRosterSlots(state);
    for (let i = 0; i < slots; i++) {
      if (!state.roster[i]) {
        state.roster[i] = picked.id;
        break;
      }
    }
  } else {
    const entry = state.officers[picked.id];
    if (entry.level >= 10) {
      overflowMedals = rarity === "legendary" ? 25 : rarity === "epic" ? 12 : rarity === "rare" ? 6 : 3;
      state.medals += overflowMedals;
    } else {
      entry.shards += 1;
      const needed = getShardsForNextLevel(entry.level);
      if (entry.shards >= needed) {
        entry.shards -= needed;
        entry.level += 1;
        leveledUp = true;
      }
    }
  }

  checkAchievements(state);
  saveState(state);
  return {
    officer: picked,
    entry: state.officers[picked.id],
    isNew,
    leveledUp,
    overflowMedals
  };
}

// Daily Orders & Login Calendar
export function ensureDailyOrders(state) {
  const today = getLocalDateKey();
  if (state.daily.date === today && state.daily.orders.length === 3) return;

  const seed = hashString("trench_" + today);
  const pool = [...DAILY_ORDER_TEMPLATES];
  const chosen = [];
  let s = seed;
  for (let i = 0; i < 3 && pool.length > 0; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const idx = s % pool.length;
    const tpl = pool.splice(idx, 1)[0];
    chosen.push({
      id: tpl.id,
      type: tpl.type,
      target: tpl.target,
      progress: 0,
      claimed: false,
      title: tpl.title,
      desc: tpl.desc,
      reward: { ...tpl.reward }
    });
  }
  state.daily = { date: today, orders: chosen };
}

export function trackDailyProgress(state, type, amount = 1) {
  ensureDailyOrders(state);
  for (const o of state.daily.orders) {
    if (o.type === type && !o.claimed) {
      o.progress = Math.min(o.target, o.progress + amount);
    }
  }
}

export function canClaimDailyLogin(state) {
  return state.login.lastClaimDate !== getLocalDateKey();
}

export function claimDailyLogin(state) {
  if (!canClaimDailyLogin(state)) return null;
  const idx = state.login.streakDay % LOGIN_CALENDAR.length;
  const entry = LOGIN_CALENDAR[idx];
  if (entry.reward.crates) state.crates += entry.reward.crates;
  if (entry.reward.medals) state.medals += entry.reward.medals;
  if (entry.reward.stars) state.stars += entry.reward.stars;
  state.login.lastClaimDate = getLocalDateKey();
  state.login.streakDay = (idx + 1) % LOGIN_CALENDAR.length;
  state.login.totalClaimed += 1;
  checkAchievements(state);
  saveState(state);
  return entry;
}

export function checkAchievements(state) {
  const newlyUnlocked = [];
  for (const a of ACHIEVEMENTS) {
    if (!state.achievements[a.id] && a.check(state)) {
      state.achievements[a.id] = true;
      newlyUnlocked.push(a);
    }
  }
  return newlyUnlocked;
}

export function computeOfflineEarnings(state) {
  const now = Date.now();
  const elapsedSec = Math.floor((now - (state.lastSavedAt || now)) / 1000);
  if (elapsedSec < 60) return null; // less than 1 min, skip modal

  const mults = computeMultipliers(state);
  const capSec = mults.offlineCapHours * 3600;
  const effectiveSec = Math.min(elapsedSec, capSec);
  const bps = getPassiveBondsPerSec(state, mults);
  const sectorStats = getSectorEnemyStats(state.sector);
  const combatEstimateBps = (sectorStats.killBond * 0.45) * mults.bondGain;
  const totalRate = (bps + combatEstimateBps) * mults.offlineRate;
  const earned = Math.max(10, Math.floor(totalRate * effectiveSec));

  return {
    elapsedSec,
    effectiveSec,
    capped: elapsedSec > capSec,
    capHours: mults.offlineCapHours,
    earned
  };
}
