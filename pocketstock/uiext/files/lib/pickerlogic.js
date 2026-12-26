// Pure helpers behind lib/linePicker.js (testable under node).
import { mergeLines } from "./lines.js";

// variant record (optionally with expand.product) -> "Product - name - size - color"
export function variantLabel(v) {
  const p = v.expand?.product;
  return [p?.name || "", v.name, v.size, v.color].filter(Boolean).join(" · ");
}

// PocketBase filter for active variants (of active products) matching a code/name search; null when the text is empty.
export function searchFilter(text) {
  const s = String(text || "").trim().replace(/[\\"]/g, "");
  if (!s) return null;
  return `active = true && product.active = true && (code ~ "${s}" || name ~ "${s}" || product.name ~ "${s}" || product.code ~ "${s}")`;
}

// "12" -> 12; anything that is not a positive whole number -> 0
export function parseQty(text) {
  const s = String(text ?? "").trim();
  if (!/^\d{1,9}$/.test(s)) return 0;
  return parseInt(s, 10);
}

export function makeRow(variant, qty = 1) {
  return { variant: variant.id, code: variant.code || "", label: variantLabel(variant), price: Number(variant.price) || 0, list: Number(variant.price) || 0, quantity: qty, text: String(qty) };
}

// Adds a variant (or increases its quantity when already present). Returns a new array.
export function addRow(rows, variant, qty = 1) {
  const i = rows.findIndex((r) => r.variant === variant.id);
  if (i < 0) return [...rows, makeRow(variant, qty)];
  return rows.map((r, j) => (j === i ? { ...r, quantity: r.quantity + qty, text: String(r.quantity + qty) } : r));
}

export function removeRow(rows, variantId) {
  return rows.filter((r) => r.variant !== variantId);
}

// rows -> merged [{variant, quantity}], or null when empty or any row has an invalid quantity.
export function rowsToLines(rows) {
  return mergeLines(rows.map((r) => ({ variant: r.variant, quantity: r.quantity })));
}

// stock records [{variant, quantity}] -> {variantId: quantity}
export function stockMap(records) {
  const m = {};
  for (const r of records) m[r.variant] = r.quantity || 0;
  return m;
}

export function available(map, variantId) {
  return map[variantId] || 0;
}

// signed integer text ("+5", "-3", "4") -> non-zero int, or 0 when invalid
export function parseChange(text) {
  const s = String(text ?? "").trim();
  if (!/^[+-]?\d{1,9}$/.test(s)) return 0;
  return parseInt(s, 10) || 0;
}

// highest price the server takes (maxUnitPrice in route_sales.go), minor units
export const MAX_PRICE = 10_000_000_000;

// Text typed in a row's price box -> the row's price. Empty means the normal price again; null is not a price.
export function typedPrice(text, list, parseMoney) {
  if (String(text ?? "").trim() === "") return list;
  const n = parseMoney(text);
  return n === null || n > MAX_PRICE ? null : n;
}

// Lines for the server: the price goes along only where it was changed, so an item left alone is
// always sold at the product's current price.
export function saleLines(priced) {
  return priced.map(({ variant, quantity, price, list }) => (price === list ? { variant, quantity } : { variant, quantity, price }));
}

// rows -> [{variant, quantity, price, list}] (unit prices in minor units) for a live subtotal; [] when empty/invalid.
export function pricedLines(rows) {
  const lines = rowsToLines(rows);
  if (!lines) return [];
  const by = Object.fromEntries(rows.map((r) => [r.variant, r]));
  return lines.map((l) => ({ ...l, price: by[l.variant].price || 0, list: by[l.variant].list ?? (by[l.variant].price || 0) }));
}

// true when a row asks for more than is available (merged rows are unique per variant)
export function overStock(row, map) {
  return row.quantity > available(map, row.variant);
}

// true when no row exceeds the available stock
export function withinStock(rows, map) {
  return rows.every((r) => !overStock(r, map));
}

// subtotal in minor units from priced lines
export function subtotalOf(priced) {
  return priced.reduce((sum, l) => sum + l.price * l.quantity, 0);
}
