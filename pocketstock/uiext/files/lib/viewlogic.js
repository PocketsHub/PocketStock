// Pure helpers behind the redesigned pages (testable under node): greetings, periods, trends,
// day grouping and stock levels.
import { LOW_STOCK, validDate } from "./reportlogic.js";

// "home.morning" | "home.afternoon" | "home.evening" for an hour of the day (0-23)
export function greetingKey(hour) {
  if (hour >= 5 && hour < 12) return "home.morning";
  return hour >= 12 && hour < 18 ? "home.afternoon" : "home.evening";
}

// "Amina Idrissi" -> "Amina", "amina@shop.com" -> "amina"
export function firstName(name) {
  return String(name || "").trim().split(/[\s@]+/)[0] || "";
}

export function initial(name) {
  return ([...String(name || "").trim()][0] || "?").toUpperCase();
}

// "2026-12-26" + n days (UTC, like the server's reports)
export function addDays(day, n) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// whole days from a to b, both included
export function daysBetween(a, b) {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000) + 1;
}

export const PERIODS = { today: 1, week: 7, month: 30 };

// the {from, to} of a named period ending today; null for "custom"
export function periodRange(kind, today) {
  const n = PERIODS[kind];
  return n ? { from: addDays(today, 1 - n), to: today } : null;
}

// One row per day of the range, so days without sales show as zero. Very long ranges keep only the
// days that had sales (a chart with thousands of points helps nobody).
export const MAX_FILLED_DAYS = 400;
export function fillDays(byDay, from, to) {
  const rows = [...(byDay || [])].sort((a, b) => (a.day < b.day ? -1 : 1));
  if (!validDate(from) || !validDate(to) || from > to || daysBetween(from, to) > MAX_FILLED_DAYS) return rows;
  const known = Object.fromEntries(rows.map((r) => [r.day, r]));
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(known[d] || { day: d, count: 0, gross: 0, discounts: 0, net: 0 });
  return out;
}

// change in whole percent, or null when there is nothing to compare with
export function percentChange(now, before) {
  if (!before) return null;
  return Math.round(((now - before) / before) * 100);
}

// A round top for a chart axis: 1, 2, 2.5, 5 or 10 times a power of ten, never below the value.
export function niceMax(value) {
  if (!(value > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 2.5, 5, 10]) if (value <= m * p) return m * p;
  return 10 * p;
}

// "out" | "low" | "ok" for a quantity
export function stockLevel(quantity, low = LOW_STOCK) {
  const q = quantity || 0;
  if (q <= 0) return "out";
  return q <= low ? "low" : "ok";
}

// Does a variant belong under a stock chip? `cells` are its quantities in the shown hubs; undefined
// means the hub never had it, which is not "out of stock".
export function matchesLevel(cells, level) {
  if (level === "all") return true;
  return cells.some((q) => q !== undefined && stockLevel(q) === level);
}

// Local calendar day of a date as YYYY-MM-DD
export function localDay(date) {
  const d = date instanceof Date ? date : new Date(String(date).replace(" ", "T"));
  if (isNaN(d)) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// "today" | "yesterday" | "YYYY-MM-DD"
export function dayKey(created, now = new Date()) {
  const day = localDay(created);
  if (day && day === localDay(now)) return "today";
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return day && day === localDay(y) ? "yesterday" : day;
}

// records (newest first) -> [{key, items}], keeping their order
export function groupByDay(records, now = new Date()) {
  const groups = [];
  for (const r of records) {
    const key = dayKey(r.created, now);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(r);
    else groups.push({ key, items: [r] });
  }
  return groups;
}

// [{quantity}] -> {units, items}
export function countUnits(lines) {
  return { units: (lines || []).reduce((n, l) => n + (Number(l.quantity) || 0), 0), items: (lines || []).length };
}

// Same calm colour for the same product every time (the tile behind a product without a photo).
const TONES = ["lime", "amber", "clay", "stone", "sky"];
export function toneOf(text) {
  let h = 0;
  for (const c of String(text || "")) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return TONES[h % TONES.length];
}

// A smooth SVG path through the points (left to right). The curve never goes above or below the two
// values it connects (monotone cubic, Fritsch-Carlson), so it can't show sales that didn't happen.
export function smoothPath(pts) {
  const f = (n) => String(Math.round(n * 100) / 100);
  if (!pts.length) return "";
  const dx = [], slope = [];
  for (let i = 0; i < pts.length - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    slope.push((pts[i + 1][1] - pts[i][1]) / dx[i]);
  }
  const tan = pts.map((_, i) => {
    if (i === 0) return slope[0] ?? 0;
    if (i === pts.length - 1) return slope[i - 1];
    const a = slope[i - 1], b = slope[i];
    if (a * b <= 0) return 0; // a peak, a low or a flat stretch: level there
    const w1 = 2 * dx[i] + dx[i - 1], w2 = dx[i] + 2 * dx[i - 1];
    return (w1 + w2) / (w1 / a + w2 / b);
  });
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < dx.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = dx[i] / 3;
    d += `C${f(x0 + h)} ${f(y0 + tan[i] * h)} ${f(x1 - h)} ${f(y1 - tan[i + 1] * h)} ${f(x1)} ${f(y1)}`;
  }
  return d;
}
