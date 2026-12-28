// Utility helpers: formatting, dates, math

const SUFFIXES = [
  "", "K", "M", "B", "T",
  "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc",
  "Ud", "Dd", "Td", "Qad", "Qid"
];

export function fmt(n) {
  if (!Number.isFinite(n)) return "0";
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (abs < 1000) {
    if (abs >= 100) return sign + Math.floor(abs).toString();
    if (abs >= 10) return sign + (Math.round(abs * 10) / 10).toString();
    return sign + (Math.round(abs * 10) / 10).toString().replace(/\.0$/, "");
  }
  const tier = Math.floor(Math.log10(abs) / 3);
  if (tier < SUFFIXES.length) {
    const scaled = abs / Math.pow(10, tier * 3);
    const fixed = scaled >= 100 ? scaled.toFixed(0) : scaled >= 10 ? scaled.toFixed(1) : scaled.toFixed(2);
    return sign + fixed.replace(/\.0+$/, "").replace(/(\.\d)0$/, "$1") + SUFFIXES[tier];
  }
  return sign + abs.toExponential(2);
}

export function fmtInt(n) {
  if (!Number.isFinite(n)) return "0";
  if (Math.abs(n) < 1000) return Math.floor(n).toString();
  return fmt(n);
}

export function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}:${r.toString().padStart(2, "0")}`;
  return `${r}s`;
}

export function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function randRange(min, max) {
  return min + Math.random() * (max - min);
}
