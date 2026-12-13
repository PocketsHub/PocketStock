// Pure helpers for the home and reports pages.
export const LOW_STOCK = 5;

const pad = (n) => String(n).padStart(2, "0");

// today's UTC date as YYYY-MM-DD (the server's reports use UTC days)
export function todayUTC(now = new Date()) {
  return `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
}

export function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return false;
  const d = new Date(s + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

// null when fine, else "invalid_date" | "range"
export function rangeError(from, to) {
  if (!validDate(from) || !validDate(to)) return "invalid_date";
  return from > to ? "range" : null;
}

export function reportQuery(from, to, hub) {
  const q = new URLSearchParams({ from, to });
  if (hub) q.set("hub", hub);
  return "?" + q.toString();
}

// Stock summary for a list of {quantity}: totals, low and zero counts.
export function summarizeStock(rows, low = LOW_STOCK) {
  let units = 0, zero = 0, lowCount = 0;
  for (const r of rows) {
    const q = r.quantity || 0;
    units += q;
    if (q <= 0) zero++;
    else if (q <= low) lowCount++;
  }
  return { variants: rows.length, units, zero, low: lowCount };
}

// Rows at or below the threshold, emptiest first.
export function lowRows(rows, low = LOW_STOCK) {
  return rows.filter((r) => (r.quantity || 0) <= low).sort((a, b) => (a.quantity || 0) - (b.quantity || 0));
}

// Safe report arrays/totals from a possibly partial response.
export function normalizeReport(res) {
  const z = { count: 0, gross: 0, discounts: 0, net: 0 };
  return {
    totals: { ...z, ...(res?.totals || {}) },
    byHub: res?.byHub || [],
    byDay: res?.byDay || [],
    bySeller: res?.bySeller || [],
  };
}
