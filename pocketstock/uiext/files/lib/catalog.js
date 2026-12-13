// Pure helpers for the products page.

// PocketBase's default id: 15 chars matching ^[a-z0-9]+$ (needed client-side so a batch can link variants).
export function newId() {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(15);
  (globalThis.crypto || { getRandomValues: (a) => a.map(() => Math.random() * 256) }).getRandomValues(bytes);
  let id = "";
  for (const b of bytes) id += chars[b % chars.length];
  return id;
}

// variants: [{price}] -> {min, max} in minor units, or null when empty.
export function priceRange(variants) {
  if (!variants.length) return null;
  const prices = variants.map((v) => v.price || 0);
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

// Single-variant mode edits exactly one row: the first active one, else the first row (which gets reactivated on save).
export function singleRows(rows) {
  const r = rows.find((x) => x.active) || rows[0];
  return r ? [r] : [];
}
