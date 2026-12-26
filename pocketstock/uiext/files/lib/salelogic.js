// Pure helpers for the sale form (testable under node).

export const MAX_RECEIPT_BYTES = 5 << 20;
// the only image types the receipt field accepts (psmigrations init)
export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"];

// same pattern as the server (route_sales.go): optional leading +, then 6-20 digits/spaces
export function validPhone(text) {
  const s = String(text ?? "").trim();
  return /^\+?[0-9 ]{6,20}$/.test(s);
}

// the client's phone is optional: empty is fine, anything else must be a valid phone
export function optionalPhone(text) {
  return String(text ?? "").trim() === "" || validPhone(text);
}

// Client-side downscale of large receipt photos (see lib/receiptImage.js).
export const DOWNSCALE_OVER_BYTES = 1.5 * 1024 * 1024;
export const DOWNSCALE_MAX_EDGE = 1600;
export const DOWNSCALE_QUALITY = 0.8;

// true when the photo is big enough to be worth re-encoding
export function needsDownscale(file) {
  return !!file && file.size > DOWNSCALE_OVER_BYTES;
}

// width/height scaled so the long edge is at most maxEdge (never upscaled), as whole pixels >= 1.
// Returns null for unusable dimensions.
export function scaledSize(width, height, maxEdge = DOWNSCALE_MAX_EDGE) {
  const w = Number(width), h = Number(height);
  if (!(w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h))) return null;
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

// "IMG_1234.HEIC" -> "IMG_1234.jpg" (name of the re-encoded file)
export function jpegName(name) {
  const base = String(name || "receipt").replace(/\.[^./\\]*$/, "");
  return (base || "receipt") + ".jpg";
}

// -> null when ok, else "type" | "size"
export function receiptProblem(file) {
  if (!file) return null;
  if (!RECEIPT_TYPES.includes(file.type)) return "type";
  if (file.size > MAX_RECEIPT_BYTES) return "size";
  return null;
}

// Discount input text -> integer value for the server, or null when invalid.
// percent: whole number 0-100; amount: money text in minor units; none: 0. Empty text counts as 0.
export function discountValue(type, text, parseMoney) {
  const s = String(text ?? "").trim();
  if (type === "none") return 0;
  if (s === "") return 0;
  if (type === "percent") return /^\d{1,3}$/.test(s) && parseInt(s, 10) <= 100 ? parseInt(s, 10) : null;
  if (type === "amount") return parseMoney(s);
  return null;
}
