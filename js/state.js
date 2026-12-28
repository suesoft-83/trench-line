// Game state, economy math, multipliers, prestige, dailies, achievements & safe persistence

import {
  UNITS, TRENCH_UPGRADES, COMMANDERS, HQ_UPGRADES, DOCTRINE_BRANCHES,
  DAILY_ORDER_TEMPLATES, LOGIN_CALENDAR, ACHIEVEMENTS,
  getMasteryMultiplier, getTheaterForSector
} from "./data.js";
import { getLocalDateKey, hashString } from "./utils.js";

export const SAVE_KEY = "trench_line_save_v1";
export const CURRENT_SCHEMA_VERSION = 2;

// Safe storage wrapper with in-memory fallback (CrazyGames restricted iframe compliance)
const memoryStore = new Map();
const safeStorage = {
  getItem(key) {
    try {
      if (typeof localStorage !== "undefined") {
        const val = localStorage.getItem(key);
        if (val !== null) return val;
      }
    } catch {}
    return memoryStore.has(key) ? memoryStore.get(key) : null;
  },
  setItem(key, val) {
    memoryStore.set(key, val);
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(key, val);
        return true;
      }
    } catch {}
    return false;
  }
};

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
    version: CURRENT_SCHEMA_VERSION,
    bonds: 20,
    totalBondsEarned: 20,
    medals: 0,
    stars: 0,
    crates: 0,
    sector: 1,
    highestSector: 1,
    highestSectorThisRun: 1,
    highestSectorThisDoctrine: 1,
    buyQty: 1, // 1, 10, 25, "max"
    muted: false,
    boost2xUntil: 0,
    freeDailyCrateDate: "",
    lastSavedAt: Date.now(),

    onboarding: {
      boughtFirstUpgrade: false,
      firedFirstArtillery: false
    },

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
      orders: []
    },

    login: {
      lastClaimDate: "",
      streakDay: 0,
      totalClaimed: 0
    },

    achievements: {},
    bossFirstCleared: {},
    theatersCleared: {},

    stats: {
      totalKills: 0,
      bossesKilled: 0,
      sectorsCleared: 0,
      armistices: 0,
      doctrineResets: 0,
      cratesOpened: 0,
      abilitiesUsed: 0,
      artilleryShells: 0,
      playTimeSec: 0
    }
  };
}

export function loadState() {
  try {
    const raw = safeStorage.getItem(SAVE_KEY);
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
    version: CURRENT_SCHEMA_VERSION,
    onboarding: { ...base.onboarding, ...(parsed.onboarding || {}) },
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
    theatersCleared: { ...(parsed.theatersCleared || {}) },
    stats: { ...base.stats, ...(parsed.stats || {}) }
  };
  // Migrate v1 saves that already played past start
  if ((parsed.version || 1) < 2) {
    if ((s.units.rifleman || 0) > 1 || s.sector > 1) s.onboarding.boughtFirstUpgrade = true;
    if ((s.stats.abilitiesUsed || 0) > 0) s.onboarding.firedFirstArtillery = true;
  }
  return sanitizeState(s);
}

export function sanitizeState(s) {
  const clampNum = (v, min = 0, max = 1e300, fallback = min) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  const clampInt = (v, min = 0, max = 1e9, fallback = min) => Math.floor(clampNum(v, min, max, fallback));

  s.bonds = clampNum(s.bonds, 0, 1e300, 0);
  s.totalBondsEarned = clampNum(s.totalBondsEarned, 0, 1e300, 0);
  s.medals = clampInt(s.medals, 0, 1e12, 0);
  s.stars = clampInt(s.stars, 0, 1e9, 0);
  s.crates = clampInt(s.crates, 0, 99999, 0);
  s.sector = clampInt(s.sector, 1, 9999, 1);
  s.highestSector = Math.max(s.sector, clampInt(s.highestSector, 1, 9999, 1));
  s.highestSectorThisRun = Math.max(s.sector, clampInt(s.highestSectorThisRun, 1, 9999, 1));
  s.highestSectorThisDoctrine = Math.max(s.sector, clampInt(s.highestSectorThisDoctrine, 1, 9999, 1));
  s.boost2xUntil = clampNum(s.boost2xUntil, 0, Date.now() + 86400000 * 7, 0);
  s.muted = !!s.muted;
  if (![1, 10, 25, "max"].includes(s.buyQty)) s.buyQty = 1;

  // Sanitize units map (only known IDs, clamped non-negative ints, rifleman >= 1)
  const cleanUnits = {};
  for (const u of UNITS) {
    cleanUnits[u.id] = clampInt(s.units?.[u.id], 0, 10000, 0);
  }
  if (cleanUnits.rifleman < 1) cleanUnits.rifleman = 1;
  s.units = cleanUnits;

  // Sanitize trench upgrades (known IDs, clamped to maxLevel)
  const cleanTrench = {};
  for (const t of TRENCH_UPGRADES) {
    cleanTrench[t.id] = clampInt(s.trench?.[t.id], 0, t.maxLevel, 0);
  }
  s.trench = cleanTrench;

  // Sanitize HQ upgrades
  const cleanHq = {};
  for (const h of HQ_UPGRADES) {
    cleanHq[h.id] = clampInt(s.hq?.[h.id], 0, h.maxLevel, 0);
  }
  s.hq = cleanHq;

  // Sanitize Doctrine nodes
  const cleanDoc = {};
  for (const b of DOCTRINE_BRANCHES) {
    for (const n of b.nodes) {
      cleanDoc[n.id] = clampInt(s.doctrine?.[n.id], 0, n.maxLevel, 0);
    }
  }
  s.doctrine = cleanDoc;

  // Sanitize Officers (only valid Commander IDs, lv 1..10, shards >= 0)
  const validCommanderIds = new Set(COMMANDERS.map(c => c.id));
  const cleanOfficers = {};
  if (s.officers && typeof s.officers === "object") {
    for (const [id, entry] of Object.entries(s.officers)) {
      if (!validCommanderIds.has(id) || !entry || typeof entry !== "object") continue;
      cleanOfficers[id] = {
        level: clampInt(entry.level, 1, 10, 1),
        shards: clampInt(entry.shards, 0, 9999, 0)
      };
    }
  }
  s.officers = cleanOfficers;

  // Sanitize Roster (length 4, no duplicates, only owned valid commanders)
  const seenRoster = new Set();
  const cleanRoster = [];
  const rawRoster = Array.isArray(s.roster) ? s.roster : [];
  for (let i = 0; i < 4; i++) {
    const id = rawRoster[i];
    if (typeof id === "string" && cleanOfficers[id] && !seenRoster.has(id)) {
      seenRoster.add(id);
      cleanRoster.push(id);
    } else {
      cleanRoster.push(null);
    }
  }
  s.roster = cleanRoster;

  // Sanitize Daily Orders against static DAILY_ORDER_TEMPLATES (prevents poisoned innerHTML titles/descs)
  const tplById = new Map(DAILY_ORDER_TEMPLATES.map(t => [t.id, t]));
  const rawOrders = Array.isArray(s.daily?.orders) ? s.daily.orders : [];
  const cleanOrders = [];
  for (const o of rawOrders) {
    const tpl = o && typeof o.id === "string" ? tplById.get(o.id) : null;
    if (!tpl) continue;
    cleanOrders.push({
      id: tpl.id,
      type: tpl.type,
      target: tpl.target,
      progress: clampInt(o.progress, 0, tpl.target, 0),
      claimed: !!o.claimed,
      title: tpl.title,
      desc: tpl.desc,
      reward: { ...tpl.reward }
    });
  }
  s.daily = {
    date: typeof s.daily?.date === "string" ? s.daily.date.slice(0, 16) : "",
    orders: cleanOrders.length === 3 ? cleanOrders : []
  };

  // Sanitize Login & Stats
  s.login = {
    lastClaimDate: typeof s.login?.lastClaimDate === "string" ? s.login.lastClaimDate.slice(0, 16) : "",
    streakDay: clampInt(s.login?.streakDay, 0, LOGIN_CALENDAR.length - 1, 0),
    totalClaimed: clampInt(s.login?.totalClaimed, 0, 100000, 0)
  };
  s.stats = {
    totalKills: clampInt(s.stats?.totalKills, 0, 1e12, 0),
    sectorsCleared: clampInt(s.stats?.sectorsCleared, 0, 1e9, 0),
    bossesKilled: clampInt(s.stats?.bossesKilled, 0, 1e9, 0),
    armistices: clampInt(s.stats?.armistices, 0, 1e7, 0),
    doctrineResets: clampInt(s.stats?.doctrineResets, 0, 1e7, 0),
    cratesOpened: clampInt(s.stats?.cratesOpened, 0, 1e9, 0),
    abilitiesUsed: clampInt(s.stats?.abilitiesUsed, 0, 1e9, 0),
    artilleryShells: clampInt(s.stats?.artilleryShells, 0, 1e9, 0),
    playTimeSec: clampNum(s.stats?.playTimeSec, 0, 1e11, 0)
  };
  return s;
}

export function saveState(state) {
  state.lastSavedAt = Date.now();
  try {
    return safeStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    return false;
  }
}

export function exportSaveString(state) {
  state.lastSavedAt = Date.now();
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function importSaveString(str) {
  const bin = atob(str.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json);
  if (!parsed || typeof parsed !== "object" || typeof parsed.sector !== "number") {
    throw new Error("Invalid save data");
  }
  return mergeState(parsed);
}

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

export function computeMultipliers(state) {
  const hq = state.hq;
  const doc = state.doctrine;
  const tr = state.trench;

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
    (1 + (hq.hq_dmg || 0) * 0.30) *
    (1 + (doc.art_4 || 0) * 0.35) *
    (1 + off.allDmg + off.medalGain * 0.5) *
    (1 + achDmg);

  const allHp =
    (1 + (hq.hq_hp || 0) * 0.30) *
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
    (1 + (hq.hq_bonds || 0) * 0.30) *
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

// Hardened geometric series cost calculation (zero NaN/Infinity bugs)
export function calcBatchCost(baseCost, growth, currentLevel, count, discount = 1) {
  if (count <= 0 || !Number.isFinite(currentLevel)) return 0;
  const first = baseCost * Math.pow(growth, currentLevel) * discount;
  if (!Number.isFinite(first)) return Number.MAX_VALUE;
  if (count === 1) return Math.ceil(first);
  const pow = Math.pow(growth, count);
  if (!Number.isFinite(pow)) return Number.MAX_VALUE;
  const sum = first * (pow - 1) / (growth - 1);
  return Number.isFinite(sum) ? Math.ceil(sum) : Number.MAX_VALUE;
}

export function calcMaxAffordable(baseCost, growth, currentLevel, budget, discount = 1, maxCap = Infinity) {
  const remaining = Math.max(0, maxCap - currentLevel);
  if (remaining <= 0 || !Number.isFinite(budget) || budget <= 0) return { count: 0, cost: 0 };
  const first = baseCost * Math.pow(growth, currentLevel) * discount;
  if (!Number.isFinite(first) || budget < Math.ceil(first)) {
    return { count: 0, cost: Number.isFinite(first) ? Math.ceil(first) : Number.MAX_VALUE };
  }
  const ratio = (budget * (growth - 1)) / first + 1;
  if (!Number.isFinite(ratio) || ratio <= 1) {
    return { count: 1, cost: Math.ceil(first) };
  }
  const raw = Math.floor(Math.log(ratio) / Math.log(growth));
  let count = Math.max(1, Math.min(remaining, raw, 500));
  while (count > 1 && calcBatchCost(baseCost, growth, currentLevel, count, discount) > budget) {
    count--;
  }
  return { count, cost: calcBatchCost(baseCost, growth, currentLevel, count, discount) };
}

export function getUnitStats(unitDef, level, mults, state) {
  if (level <= 0) {
    return { dmg: unitDef.baseDmg, hp: unitDef.baseHp, dps: unitDef.baseDmg * unitDef.fireRate, spawnTime: unitDef.spawnTime, mastery: 1 };
  }
  const mastery = getMasteryMultiplier(level);
  const linearScale = 1 + (level - 1) * 0.18;
  const expScale = Math.pow(1.022, level - 1);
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
  const hp = unitDef.baseHp * (1 + (level - 1) * 0.16) * Math.pow(1.018, level - 1) * Math.sqrt(mastery) * hpMult;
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

export function getPassiveBondsPerSec(state, mults) {
  const trLv = state.trench.supply_train || 0;
  const sectorBase = 1.8 * Math.pow(1.40, state.sector - 1);
  const trainBase = trLv > 0 ? (3.5 * trLv * Math.pow(1.16, trLv - 1) + sectorBase * 0.30 * trLv) : 0;
  return (trainBase + sectorBase * 0.12) * mults.bondGain;
}

// Re-tuned 30-day progression curve:
// S1 ~20s, S5 Boss (Iron Pillbox) ~5-7 min on Run 1 -> first Armistice!
// S15-S30 require multiple Armistices + Commanders; S31-S90 require War Doctrines + deep progression.
export function getSectorEnemyStats(sector) {
  const { endless, modifier } = getTheaterForSector(sector);
  const isBoss = sector % 5 === 0;
  const hpScale = Math.pow(1.58, sector - 1);
  const dmgScale = Math.pow(1.44, sector - 1);
  const bondScale = Math.pow(1.44, sector - 1);

  const modHp = modifier ? modifier.hpMult : 1;
  const modDmg = modifier ? modifier.dmgMult : 1;
  const modBond = modifier ? modifier.bondMult : 1;

  const bunkerHp = Math.round(220 * hpScale * (isBoss ? 3.5 : 1) * modHp);
  const troopHp = Math.round(26 * Math.pow(1.55, sector - 1) * modHp);
  const troopDmg = Math.round(5.5 * dmgScale * modDmg);
  const killBond = Math.max(2, Math.round(5.5 * bondScale * modBond));
  const clearBond = Math.round(32 * bondScale * (isBoss ? 3.0 : 1) * modBond);

  return { isBoss, endless, modifier, bunkerHp, troopHp, troopDmg, killBond, clearBond };
}

export function getPendingMedals(state) {
  if (state.highestSectorThisRun < 5) return 0;
  const mults = computeMultipliers(state);
  const raw = Math.pow(state.highestSectorThisRun - 4, 1.45) * 3;
  return Math.max(2, Math.floor(raw * mults.medalGain));
}

export function performArmistice(state, doubleMedals = false) {
  const earned = getPendingMedals(state) * (doubleMedals ? 2 : 1);
  if (earned <= 0) return 0;

  state.medals += earned;
  state.stats.armistices += 1;

  for (const u of UNITS) state.units[u.id] = u.id === "rifleman" ? 1 : 0;
  for (const t of TRENCH_UPGRADES) state.trench[t.id] = 0;

  const startSkip = Math.min(Math.max(1, state.highestSector - 2), 1 + (state.hq.hq_skip || 0) * 2);
  state.sector = startSkip;
  state.highestSectorThisRun = startSkip;

  const startBondsLv = state.hq.hq_start_bonds || 0;
  const startBonds = 25 + (startBondsLv > 0 ? Math.round(140 * Math.pow(2.5, startBondsLv - 1)) : 0);
  state.bonds = startBonds;

  state.abilities.whistleCd = 0;
  state.abilities.whistleActive = 0;
  state.abilities.artilleryCd = 0;
  state.abilities.supplyCd = 0;

  checkAchievements(state);
  saveState(state);
  return earned;
}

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
  state.bonds = 60;

  checkAchievements(state);
  saveState(state);
  return earned;
}

export function openSupplyCrate(state) {
  if (state.crates <= 0) return null;
  state.crates -= 1;
  state.stats.cratesOpened += 1;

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
  let autoEquippedSlot = 0;

  if (!state.officers[picked.id]) {
    state.officers[picked.id] = { level: 1, shards: 0 };
    isNew = true;
    const slots = getUnlockedRosterSlots(state);
    for (let i = 0; i < slots; i++) {
      if (!state.roster[i]) {
        state.roster[i] = picked.id;
        autoEquippedSlot = i + 1;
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
    overflowMedals,
    autoEquippedSlot
  };
}

export function ensureDailyOrders(state) {
  const today = getLocalDateKey();
  if (state.daily.date === today && state.daily.orders.length === 3) return false;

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
  return true;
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
  if (!Number.isFinite(state.lastSavedAt) || state.lastSavedAt > now) {
    state.lastSavedAt = now;
    return null;
  }
  const elapsedSec = Math.floor((now - state.lastSavedAt) / 1000);
  if (!Number.isFinite(elapsedSec) || elapsedSec < 60) return null;

  const mults = computeMultipliers(state);
  const capSec = mults.offlineCapHours * 3600;
  const effectiveSec = Math.min(elapsedSec, capSec);
  const bps = getPassiveBondsPerSec(state, mults);
  const sectorStats = getSectorEnemyStats(state.sector);
  const combatEstimateBps = (sectorStats.killBond * 0.40) * mults.bondGain;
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
