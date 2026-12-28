// Game configuration & static definitions for TRENCH LINE: No Man's Land

import { fmt } from "./utils.js";

export const THEATERS = [
  {
    id: "western_mud",
    index: 0,
    name: "Western Front Mud",
    shortName: "T1",
    sectors: [1, 15],
    weather: "rain",
    hazard: "Heavy Mud (-8% enemy speed)",
    bossName: "Iron Pillbox",
    bossType: "pillbox",
    palette: {
      skyTop: "#263033",
      skyBottom: "#576561",
      hillFar: "#353f38",
      hillNear: "#283025",
      groundTop: "#4f3f2b",
      groundDeep: "#2a2015",
      trenchWood: "#5e462c",
      accent: "#7a8c76"
    }
  },
  {
    id: "somme_craters",
    index: 1,
    name: "Somme Craterlands",
    shortName: "T2",
    sectors: [16, 30],
    weather: "gas",
    hazard: "Mustard Gas Haze",
    bossName: "Heavy Howitzer Battery",
    bossType: "howitzer",
    palette: {
      skyTop: "#333622",
      skyBottom: "#6d7042",
      hillFar: "#46482e",
      hillNear: "#333622",
      groundTop: "#544933",
      groundDeep: "#2e271a",
      trenchWood: "#614c2f",
      accent: "#9ca84c"
    }
  },
  {
    id: "frozen_east",
    index: 2,
    name: "Frozen Eastern Front",
    shortName: "T3",
    sectors: [31, 45],
    weather: "snow",
    hazard: "Blizzard Snowfall",
    bossName: "Armored Snow Train",
    bossType: "train",
    palette: {
      skyTop: "#1d2b3b",
      skyBottom: "#5e7a93",
      hillFar: "#4a6173",
      hillNear: "#324454",
      groundTop: "#cfdbe3",
      groundDeep: "#6c7f8f",
      trenchWood: "#57483c",
      accent: "#93c5fd"
    }
  },
  {
    id: "desert_sinai",
    index: 3,
    name: "Desert Sinai Offensive",
    shortName: "T4",
    sectors: [46, 60],
    weather: "sandstorm",
    hazard: "Scorching Sandstorm",
    bossName: "Desert Landship",
    bossType: "landship",
    palette: {
      skyTop: "#4a3018",
      skyBottom: "#c28c4a",
      hillFar: "#9e6b35",
      hillNear: "#784c22",
      groundTop: "#c99a5b",
      groundDeep: "#805828",
      trenchWood: "#6e4b26",
      accent: "#fbbf24"
    }
  },
  {
    id: "alpine_ridge",
    index: 4,
    name: "Alpine Ridge Assault",
    shortName: "T5",
    sectors: [61, 75],
    weather: "mist",
    hazard: "High-Altitude Mountain Mist",
    bossName: "Mountain Siege Gun",
    bossType: "siegegun",
    palette: {
      skyTop: "#252f3b",
      skyBottom: "#738594",
      hillFar: "#4f5c66",
      hillNear: "#38424a",
      groundTop: "#6d7478",
      groundDeep: "#3a4045",
      trenchWood: "#594836",
      accent: "#cbd5e1"
    }
  },
  {
    id: "night_fortress",
    index: 5,
    name: "Night Steel Fortress",
    shortName: "T6",
    sectors: [76, 90],
    weather: "night",
    hazard: "Searchlights & Star Flares",
    bossName: "Dreadnought Citadel",
    bossType: "citadel",
    palette: {
      skyTop: "#090d16",
      skyBottom: "#1d283d",
      hillFar: "#141b29",
      hillNear: "#0f141f",
      groundTop: "#363a42",
      groundDeep: "#1c1f26",
      trenchWood: "#424752",
      accent: "#f87171"
    }
  }
];

export const ENDLESS_MODIFIERS = [
  { id: "iron_armor", name: "Iron Plating", desc: "Enemies +20% HP, +35% Bond Drop", hpMult: 1.2, dmgMult: 1.0, bondMult: 1.35 },
  { id: "rapid_wave", name: "Shock Reserves", desc: "Faster enemy waves, +30% Bond Drop", hpMult: 1.0, dmgMult: 1.15, bondMult: 1.3 },
  { id: "artillery_storm", name: "Artillery Storm", desc: "High intensity, +45% Bond Drop", hpMult: 1.15, dmgMult: 1.2, bondMult: 1.45 },
  { id: "night_raid", name: "Night Raid", desc: "Elite garrison, +40% Bond Drop", hpMult: 1.25, dmgMult: 1.1, bondMult: 1.4 }
];

export function getTheaterForSector(sector) {
  if (sector <= 90) {
    const idx = Math.min(5, Math.floor((sector - 1) / 15));
    return { theater: THEATERS[idx], endless: false, modifier: null };
  }
  const endlessTier = Math.floor((sector - 91) / 5);
  const theater = THEATERS[endlessTier % THEATERS.length];
  const modifier = ENDLESS_MODIFIERS[endlessTier % ENDLESS_MODIFIERS.length];
  return { theater, endless: true, modifier };
}

export const UNITS = [
  {
    id: "rifleman",
    name: "Rifleman",
    icon: "🪖",
    role: "Frontline Infantry",
    kind: "infantry",
    baseCost: 15,
    costGrowth: 1.16,
    baseDmg: 6,
    baseHp: 42,
    range: 92,
    speed: 34,
    fireRate: 1.1,
    spawnTime: 2.4,
    projectile: "bullet",
    splash: 0
  },
  {
    id: "raider",
    name: "Trench Raider",
    icon: "💣",
    role: "Grenadier • Splash",
    kind: "infantry",
    baseCost: 110,
    costGrowth: 1.165,
    baseDmg: 24,
    baseHp: 85,
    range: 78,
    speed: 38,
    fireRate: 0.65,
    spawnTime: 3.5,
    projectile: "grenade",
    splash: 34
  },
  {
    id: "mg",
    name: "Machine Gunner",
    icon: "🔫",
    role: "Rapid Suppressor",
    kind: "infantry",
    baseCost: 750,
    costGrowth: 1.17,
    baseDmg: 28,
    baseHp: 150,
    range: 125,
    speed: 25,
    fireRate: 2.7,
    spawnTime: 4.6,
    projectile: "tracer",
    splash: 0
  },
  {
    id: "flamer",
    name: "Flamethrower",
    icon: "🔥",
    role: "Close Cone AoE",
    kind: "infantry",
    baseCost: 5200,
    costGrowth: 1.175,
    baseDmg: 120,
    baseHp: 390,
    range: 64,
    speed: 32,
    fireRate: 2.0,
    spawnTime: 5.6,
    projectile: "flame",
    splash: 46
  },
  {
    id: "mortar",
    name: "Mortar Crew",
    icon: "🎯",
    role: "Long-Range Shells",
    kind: "artillery",
    baseCost: 42000,
    costGrowth: 1.18,
    baseDmg: 520,
    baseHp: 360,
    range: 245,
    speed: 19,
    fireRate: 0.42,
    spawnTime: 6.8,
    projectile: "mortar",
    splash: 56
  },
  {
    id: "stormtrooper",
    name: "Stormtrooper",
    icon: "⚡",
    role: "Armored Shock • Crit",
    kind: "infantry",
    baseCost: 380000,
    costGrowth: 1.18,
    baseDmg: 1350,
    baseHp: 1500,
    range: 96,
    speed: 46,
    fireRate: 1.85,
    spawnTime: 6.0,
    projectile: "tracer",
    splash: 0,
    bonusCrit: 0.2
  },
  {
    id: "tank",
    name: "Mark IV Tank",
    icon: "🛡️",
    role: "Heavy Armor • Cannon",
    kind: "armor",
    baseCost: 4200000,
    costGrowth: 1.185,
    baseDmg: 6500,
    baseHp: 9000,
    range: 145,
    speed: 18,
    fireRate: 0.55,
    spawnTime: 10.5,
    projectile: "shell",
    splash: 48
  },
  {
    id: "biplane",
    name: "Biplane Bomber",
    icon: "✈️",
    role: "Air Strike • Carpet Bomb",
    kind: "air",
    baseCost: 55000000,
    costGrowth: 1.19,
    baseDmg: 28000,
    baseHp: 5200,
    range: 420,
    speed: 95,
    fireRate: 2.5,
    spawnTime: 12.5,
    projectile: "bomb",
    splash: 60
  }
];

export const TRENCH_UPGRADES = [
  {
    id: "barbed_wire",
    name: "Barbed Wire",
    icon: "⛓️",
    desc: "Slows enemies near your trench & deals thorn damage.",
    baseCost: 50,
    costGrowth: 1.42,
    maxLevel: 50,
    effectText: (lv, mults) => lv === 0 ? "Not built" : `-${Math.min(60, 12 + lv * 1.5).toFixed(0)}% enemy speed, ${fmt(lv * 18 * (mults?.allDmg || 1))} thorn DPS`
  },
  {
    id: "pillbox",
    name: "Concrete Pillbox",
    icon: "🏰",
    desc: "Auto-firing home defense turret mounted on your trench.",
    baseCost: 160,
    costGrowth: 1.4,
    maxLevel: 100,
    effectText: (lv, mults) => lv === 0 ? "Not built" : `${(1 + lv * 0.08).toFixed(1)} shots/s • ${fmt(22 * Math.pow(1.2, lv - 1) * (mults?.allDmg || 1))} dmg`
  },
  {
    id: "hospital",
    name: "Field Hospital",
    icon: "🏥",
    desc: "Heals frontline troops & revives fallen allies.",
    baseCost: 420,
    costGrowth: 1.45,
    maxLevel: 50,
    effectText: (lv) => lv === 0 ? "Not built" : `+${(lv * 2.5).toFixed(1)}% HP heal & ${Math.min(45, 5 + lv * 1.2).toFixed(0)}% revive chance`
  },
  {
    id: "ammo_depot",
    name: "Ammo Depot",
    icon: "📦",
    desc: "Boosts global fire rate for all units.",
    baseCost: 750,
    costGrowth: 1.48,
    maxLevel: 50,
    effectText: (lv) => `+${lv * 6}% global fire rate`
  },
  {
    id: "supply_train",
    name: "Supply Train",
    icon: "🚂",
    desc: "Generates passive War Bonds/sec & boosts offline earnings.",
    baseCost: 260,
    costGrowth: 1.4,
    maxLevel: 100,
    effectText: (lv) => lv === 0 ? "Not built" : `Passive War Bonds/sec & +${lv * 5}% offline rate`
  },
  {
    id: "intel_bunker",
    name: "Intel Bunker",
    icon: "📡",
    desc: "Increases global Crit Chance & Boss Crate drop chance.",
    baseCost: 1500,
    costGrowth: 1.52,
    maxLevel: 40,
    effectText: (lv) => `+${(lv * 1.2).toFixed(1)}% crit chance & +${(lv * 2).toFixed(0)}% Boss crate odds`
  }
];

export const COMMANDERS = [
  // Common (4)
  {
    id: "sgt_miller",
    name: "Sgt. Miller",
    title: "Trench Veteran",
    icon: "🎖️",
    rarity: "common",
    stat: "infantryDmg",
    baseVal: 0.25,
    perLevel: 0.15,
    desc: (v) => `+${Math.round(v * 100)}% Infantry Damage`
  },
  {
    id: "cpl_hansen",
    name: "Cpl. Hansen",
    title: "Quartermaster",
    icon: "💼",
    rarity: "common",
    stat: "bondGain",
    baseVal: 0.20,
    perLevel: 0.12,
    desc: (v) => `+${Math.round(v * 100)}% War Bond Gain`
  },
  {
    id: "doc_keller",
    name: "Dr. Keller",
    title: "Field Surgeon",
    icon: "⛑️",
    rarity: "common",
    stat: "allHp",
    baseVal: 0.25,
    perLevel: 0.15,
    desc: (v) => `+${Math.round(v * 100)}% All Unit HP`
  },
  {
    id: "lt_vance",
    name: "Lt. Vance",
    title: "Drill Instructor",
    icon: "📢",
    rarity: "common",
    stat: "spawnSpeed",
    baseVal: 0.12,
    perLevel: 0.06,
    desc: (v) => `+${Math.round(v * 100)}% Unit Spawn Speed`
  },
  // Rare (4)
  {
    id: "capt_rourke",
    name: "Capt. Rourke",
    title: "Siege Gunner",
    icon: "💥",
    rarity: "rare",
    stat: "artilleryDmg",
    baseVal: 0.45,
    perLevel: 0.25,
    desc: (v) => `+${Math.round(v * 100)}% Mortar & Artillery Damage`
  },
  {
    id: "maj_petrova",
    name: "Maj. Petrova",
    title: "Iron Vanguard",
    icon: "🛡️",
    rarity: "rare",
    stat: "armorPower",
    baseVal: 0.45,
    perLevel: 0.25,
    desc: (v) => `+${Math.round(v * 100)}% Tank Damage & HP`
  },
  {
    id: "lt_duval",
    name: "Lt. Duval",
    title: "Ace Observer",
    icon: "🛩️",
    rarity: "rare",
    stat: "critChance",
    baseVal: 0.08,
    perLevel: 0.03,
    desc: (v) => `+${Math.round(v * 100)}% Global Crit Chance`
  },
  {
    id: "eng_novak",
    name: "Eng. Novak",
    title: "Rail Chief",
    icon: "🚂",
    rarity: "rare",
    stat: "offlineBonus",
    baseVal: 0.40,
    perLevel: 0.20,
    desc: (v) => `+${Math.round(v * 100)}% Passive & Offline Bonds`
  },
  // Epic (2)
  {
    id: "col_thorne",
    name: "Col. Thorne",
    title: "Storm Commander",
    icon: "⚔️",
    rarity: "epic",
    stat: "allDmg",
    baseVal: 0.55,
    perLevel: 0.30,
    desc: (v) => `+${Math.round(v * 100)}% All Unit Damage`
  },
  {
    id: "col_kuroda",
    name: "Col. Kuroda",
    title: "Signal Master",
    icon: "📡",
    rarity: "epic",
    stat: "abilityPower",
    baseVal: 0.40,
    perLevel: 0.20,
    desc: (v) => `+${Math.round(v * 100)}% Active Ability Power & Speed`
  },
  // Legendary (2)
  {
    id: "gen_halcrow",
    name: "Gen. Halcrow",
    title: "Supreme Marshal",
    icon: "👑",
    rarity: "legendary",
    stat: "medalGain",
    baseVal: 0.45,
    perLevel: 0.25,
    desc: (v) => `+${Math.round(v * 100)}% Command Medals & All Damage`
  },
  {
    id: "baron_steele",
    name: "Baron Steele",
    title: "Sky Dreadnought",
    icon: "🦅",
    rarity: "legendary",
    stat: "bossSlayer",
    baseVal: 0.75,
    perLevel: 0.40,
    desc: (v) => `+${Math.round(v * 100)}% Boss Damage & War Bonds`
  }
];

export const HQ_UPGRADES = [
  { id: "hq_dmg", name: "Iron Barrage", icon: "⚔️", desc: "+30% All Unit Damage per level", baseCost: 2, costGrowth: 1.55, maxLevel: 50 },
  { id: "hq_hp", name: "Steel Helmets", icon: "🪖", desc: "+30% All Unit HP per level", baseCost: 2, costGrowth: 1.55, maxLevel: 50 },
  { id: "hq_spawn", name: "Rapid Mobilization", icon: "⚡", desc: "+12% Unit Spawn Speed per level", baseCost: 3, costGrowth: 1.65, maxLevel: 25 },
  { id: "hq_bonds", name: "War Economy", icon: "★", desc: "+30% War Bond Gain per level", baseCost: 2, costGrowth: 1.55, maxLevel: 50 },
  { id: "hq_start_bonds", name: "War Chest", icon: "💰", desc: "Start after Armistice with bonus War Bonds", baseCost: 3, costGrowth: 1.75, maxLevel: 20 },
  { id: "hq_offline", name: "Supply Logistics", icon: "🕒", desc: "+2h Offline Cap (up to 24h) & +15% Offline Rate", baseCost: 4, costGrowth: 1.75, maxLevel: 8 },
  { id: "hq_crit", name: "Sharpshooter Drill", icon: "🎯", desc: "+3% Crit Chance & +25% Crit Damage", baseCost: 4, costGrowth: 1.7, maxLevel: 15 },
  { id: "hq_cooldown", name: "Signal Corps", icon: "📯", desc: "-8% Active Ability Cooldowns", baseCost: 5, costGrowth: 1.85, maxLevel: 7 },
  { id: "hq_discount", name: "Quartermaster", icon: "📋", desc: "-4% Unit & Trench Upgrade Costs", baseCost: 5, costGrowth: 1.8, maxLevel: 10 },
  { id: "hq_skip", name: "Forward Outpost", icon: "🚩", desc: "Start Armistice +2 Sectors ahead (below record)", baseCost: 8, costGrowth: 1.9, maxLevel: 15 }
];

export const DOCTRINE_BRANCHES = [
  {
    id: "armored",
    name: "Armored Spearhead",
    icon: "🛡️",
    nodes: [
      { id: "arm_1", name: "Tank Armor Plating", desc: "+60% Tank HP & +30% All Unit HP per lv", cost: 1, maxLevel: 5 },
      { id: "arm_2", name: "Reactive Shielding", desc: "Tanks project a shield reducing nearby ally dmg by 20%/lv", cost: 2, maxLevel: 3 },
      { id: "arm_3", name: "Diesel Overdrive", desc: "+25% Tank speed, fire rate & spawn rate per lv", cost: 3, maxLevel: 4 },
      { id: "arm_4", name: "Heavy Repair Crews", desc: "Tanks regenerate 4% Max HP/sec per lv", cost: 4, maxLevel: 3 },
      { id: "arm_5", name: "Landship Vanguard", desc: "+100% Boss damage & 20% chance for double Tank spawn", cost: 6, maxLevel: 3 }
    ]
  },
  {
    id: "artillery",
    name: "Artillery Supremacy",
    icon: "💥",
    nodes: [
      { id: "art_1", name: "Creeping Barrage", desc: "+2 shells per Artillery Barrage & +40% Artillery dmg/lv", cost: 1, maxLevel: 5 },
      { id: "art_2", name: "Napalm Craters", desc: "Artillery leaves burning craters dealing DPS for 8s", cost: 2, maxLevel: 3 },
      { id: "art_3", name: "Counter-Battery Radar", desc: "Mortars & Biplanes gain +25% Crit & +50% Splash dmg/lv", cost: 3, maxLevel: 4 },
      { id: "art_4", name: "Shrapnel Rounds", desc: "+20% AoE radius & +35% All Unit Damage per lv", cost: 4, maxLevel: 3 },
      { id: "art_5", name: "Railway Supergun", desc: "Auto-fires a free Artillery strike every 20s (-3s/lv)", cost: 6, maxLevel: 3 }
    ]
  },
  {
    id: "infantry",
    name: "Infantry Swarm",
    icon: "🪖",
    nodes: [
      { id: "inf_1", name: "Squad Deployment", desc: "+18% chance per lv for Infantry to spawn in pairs", cost: 1, maxLevel: 5 },
      { id: "inf_2", name: "Bayonet Frenzy", desc: "Whistle Charge +4s duration & +35% extra fire rate/lv", cost: 2, maxLevel: 3 },
      { id: "inf_3", name: "Trench Medics", desc: "Field Hospital heal & revive rate doubled per lv", cost: 3, maxLevel: 4 },
      { id: "inf_4", name: "Storm Tactics", desc: "+25% Infantry move speed, fire rate & damage per lv", cost: 4, maxLevel: 3 },
      { id: "inf_5", name: "Endless Reserves", desc: "+50% Command Medals & +50% War Bonds per lv", cost: 6, maxLevel: 3 }
    ]
  }
];

export const DAILY_ORDER_TEMPLATES = [
  { id: "kills_1", type: "kills", target: 60, title: "Clear the Wire", desc: "Eliminate 60 enemy troops", reward: { crates: 1, medals: 3 } },
  { id: "kills_2", type: "kills", target: 180, title: "Attrition Warfare", desc: "Eliminate 180 enemy troops", reward: { crates: 1, medals: 6 } },
  { id: "sectors_1", type: "sectors", target: 3, title: "Push the Front", desc: "Capture 3 sectors", reward: { crates: 1, medals: 4 } },
  { id: "sectors_2", type: "sectors", target: 8, title: "Major Offensive", desc: "Capture 8 sectors", reward: { crates: 2, medals: 8 } },
  { id: "upgrades_1", type: "upgrades", target: 25, title: "War Production", desc: "Buy 25 unit or trench levels", reward: { crates: 1, medals: 4 } },
  { id: "upgrades_2", type: "upgrades", target: 60, title: "Total Mobilization", desc: "Buy 60 unit or trench levels", reward: { crates: 1, medals: 7 } },
  { id: "abilities_1", type: "abilities", target: 4, title: "Tactical Command", desc: "Trigger 4 active abilities", reward: { crates: 1, medals: 4 } },
  { id: "boss_1", type: "bosses", target: 1, title: "Bunker Buster", desc: "Destroy 1 Boss Bunker", reward: { crates: 2, medals: 6 } },
  { id: "artillery_1", type: "artillery", target: 2, title: "Fire for Effect", desc: "Call 2 Artillery Barrages", reward: { crates: 1, medals: 5 } }
];

export const LOGIN_CALENDAR = [
  { day: 1, label: "1 Crate", reward: { crates: 1 } },
  { day: 2, label: "5 Medals", reward: { medals: 5 } },
  { day: 3, label: "2 Crates", reward: { crates: 2 } },
  { day: 4, label: "12 Medals", reward: { medals: 12 } },
  { day: 5, label: "2 Crates", reward: { crates: 2 } },
  { day: 6, label: "25 Medals", reward: { medals: 25 } },
  { day: 7, label: "3 Crates + 1★", reward: { crates: 3, stars: 1 } }
];

export const ACHIEVEMENTS = [
  { id: "s_5", name: "First Breakthrough", desc: "Reach Sector 5", bonus: "+5% All Dmg", check: (s) => s.highestSector >= 5 },
  { id: "s_15", name: "Mud Conqueror", desc: "Clear Theater 1 (Sector 15)", bonus: "+8% All Dmg", check: (s) => s.highestSector >= 16 },
  { id: "s_30", name: "Somme Victor", desc: "Clear Theater 2 (Sector 30)", bonus: "+10% All Dmg", check: (s) => s.highestSector >= 31 },
  { id: "s_45", name: "Winter General", desc: "Clear Theater 3 (Sector 45)", bonus: "+12% All Dmg", check: (s) => s.highestSector >= 46 },
  { id: "s_60", name: "Desert Fox", desc: "Clear Theater 4 (Sector 60)", bonus: "+15% All Dmg", check: (s) => s.highestSector >= 61 },
  { id: "s_75", name: "Alpine Master", desc: "Clear Theater 5 (Sector 75)", bonus: "+15% All Dmg", check: (s) => s.highestSector >= 76 },
  { id: "s_90", name: "Citadel Breaker", desc: "Clear Campaign (Sector 90)", bonus: "+25% All Dmg", check: (s) => s.highestSector >= 91 },
  { id: "s_120", name: "Endless Legend", desc: "Reach Sector 120", bonus: "+25% All Dmg", check: (s) => s.highestSector >= 120 },
  { id: "k_50", name: "Skirmisher", desc: "Defeat 50 enemies", bonus: "+5% Bonds", check: (s) => s.stats.totalKills >= 50 },
  { id: "k_500", name: "Sharpshooter", desc: "Defeat 500 enemies", bonus: "+8% Bonds", check: (s) => s.stats.totalKills >= 500 },
  { id: "k_2500", name: "Frontline Ace", desc: "Defeat 2,500 enemies", bonus: "+10% Bonds", check: (s) => s.stats.totalKills >= 2500 },
  { id: "k_10000", name: "Iron Division", desc: "Defeat 10,000 enemies", bonus: "+15% Bonds", check: (s) => s.stats.totalKills >= 10000 },
  { id: "b_1", name: "Bunker Cracker", desc: "Destroy 1 Boss Bunker", bonus: "+5% All Dmg", check: (s) => s.stats.bossesKilled >= 1 },
  { id: "b_10", name: "Siege Specialist", desc: "Destroy 10 Boss Bunkers", bonus: "+10% All Dmg", check: (s) => s.stats.bossesKilled >= 10 },
  { id: "b_50", name: "Fortress Bane", desc: "Destroy 50 Boss Bunkers", bonus: "+15% All Dmg", check: (s) => s.stats.bossesKilled >= 50 },
  { id: "arm_1", name: "First Armistice", desc: "Trigger 1 Armistice", bonus: "+10% Medals", check: (s) => s.stats.armistices >= 1 },
  { id: "arm_5", name: "Seasoned Marshal", desc: "Trigger 5 Armistices", bonus: "+15% Medals", check: (s) => s.stats.armistices >= 5 },
  { id: "arm_15", name: "Grand Strategist", desc: "Trigger 15 Armistices", bonus: "+20% Medals", check: (s) => s.stats.armistices >= 15 },
  { id: "doc_1", name: "New Doctrine", desc: "Complete 1 War Doctrine reset", bonus: "+15% All Dmg", check: (s) => s.stats.doctrineResets >= 1 },
  { id: "u_tank", name: "Heavy Metal", desc: "Unlock Mark IV Heavy Tank", bonus: "+10% All Dmg", check: (s) => (s.units.tank || 0) >= 1 },
  { id: "u_plane", name: "Air Superiority", desc: "Unlock Biplane Bomber", bonus: "+15% All Dmg", check: (s) => (s.units.biplane || 0) >= 1 },
  { id: "m_25", name: "Veteran Squad", desc: "Reach Lv 25 on any unit", bonus: "+8% Bonds", check: (s) => Object.values(s.units).some(v => v >= 25) },
  { id: "m_100", name: "Elite Regiment", desc: "Reach Lv 100 on any unit", bonus: "+15% Bonds", check: (s) => Object.values(s.units).some(v => v >= 100) },
  { id: "c_1", name: "Officer Commission", desc: "Open 1 Supply Crate", bonus: "+5% All Dmg", check: (s) => s.stats.cratesOpened >= 1 },
  { id: "c_15", name: "Staff Corps", desc: "Open 15 Supply Crates", bonus: "+10% All Dmg", check: (s) => s.stats.cratesOpened >= 15 },
  { id: "ab_10", name: "Over the Top", desc: "Use 10 active abilities", bonus: "+5% Bonds", check: (s) => s.stats.abilitiesUsed >= 10 },
  { id: "ab_100", name: "Master Tactician", desc: "Use 100 active abilities", bonus: "+12% Bonds", check: (s) => s.stats.abilitiesUsed >= 100 },
  { id: "log_7", name: "Dedicated Officer", desc: "Claim 7 daily check-ins", bonus: "+15% Bonds", check: (s) => s.login.totalClaimed >= 7 }
];

export const MASTERY_STEP = 25;

export function getMasteryMultiplier(level) {
  const milestones = Math.floor(level / MASTERY_STEP);
  if (milestones <= 0) return 1;
  // 25 -> 2x, 50 -> 4.5x, 75 -> 11x, 100 -> 30x, then x2.6 per 25 levels
  const table = [1, 2, 4.5, 11, 30];
  if (milestones < table.length) return table[milestones];
  return table[table.length - 1] * Math.pow(2.6, milestones - (table.length - 1));
}
