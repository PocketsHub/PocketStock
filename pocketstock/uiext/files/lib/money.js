// Money is integer minor units (2 decimals).

export function formatMoney(minor, currency) {
  const n = Math.round(Number(minor) || 0);
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  const text = `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
  return currency ? `${text} ${currency}` : text;
}

// Returns integer minor units, or null when the text is not a valid non-negative amount.
export function parseMoney(text) {
  const m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(String(text ?? "").trim());
  if (!m) return null;
  return parseInt(m[1], 10) * 100 + parseInt((m[2] || "").padEnd(2, "0") || "0", 10);
}

// Mirrors computeTotals in pocketstock/route_sales.go. prices: {variantId: minorUnits}.
// On error the discount is 0 and total equals the subtotal (so the UI can still show it).
export function computeTotals(lines, prices, discountType, discountValue, maxPercent) {
  let subtotal = 0;
  for (const l of lines) subtotal += (prices[l.variant] ?? 0) * l.quantity;
  const fail = (error) => ({ subtotal, discount: 0, total: subtotal, error });
  const value = discountValue ?? 0;
  if (!Number.isInteger(value) || value < 0) return fail("invalid_input");
  let discount = 0;
  switch (discountType) {
    case "none":
      if (value !== 0) return fail("invalid_input");
      break;
    case "percent":
      if (value > 100 || value > maxPercent) return fail("discount_too_high");
      discount = Math.floor((subtotal * value + 50) / 100);
      break;
    case "amount":
      if (value > subtotal || value * 100 > subtotal * maxPercent) return fail("discount_too_high");
      discount = value;
      break;
    default:
      return fail("invalid_input");
  }
  return { subtotal, discount, total: subtotal - discount, error: null };
}
