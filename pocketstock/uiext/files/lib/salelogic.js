// Pure helpers for the sale form (testable under node).

export const MAX_RECEIPT_BYTES = 5 << 20;
// the only image types the receipt field accepts (psmigrations init)
export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"];

// same pattern as the server (route_sales.go): optional leading +, then 6-20 digits/spaces
export function validPhone(text) {
  const s = String(text ?? "").trim();
  return /^\+?[0-9 ]{6,20}$/.test(s);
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
