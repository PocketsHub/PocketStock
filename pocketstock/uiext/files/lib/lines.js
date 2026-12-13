// Mirrors mergeLines in pocketstock/ledger.go: sums duplicate variants, keeps first-appearance order.
// Returns null when there are no lines or a line is invalid.
export function mergeLines(lines) {
  if (!lines || lines.length === 0) return null;
  const idx = new Map();
  const out = [];
  for (const l of lines) {
    if (!l.variant || !(l.quantity > 0)) return null;
    if (idx.has(l.variant)) {
      out[idx.get(l.variant)].quantity += l.quantity;
      continue;
    }
    idx.set(l.variant, out.length);
    out.push({ ...l });
  }
  return out;
}
