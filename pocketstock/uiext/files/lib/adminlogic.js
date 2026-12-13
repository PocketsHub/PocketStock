// Pure helpers for the hubs / staff / settings pages.

export const PREFIX_RE = /^[A-Z0-9]{0,10}$/;

// [min, max] code digit widths; must match the settings guard in codes.go
export const PRODUCT_DIGITS = [1, 8];
export const VARIANT_DIGITS = [1, 4];

// Uppercases and strips anything but A-Z/0-9, max 10 chars (what the prefix input shows).
export function normalizePrefix(text) {
  return String(text || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
}

// Mirrors FormatProductCode in codes.go: prefix + n zero-padded to digits (no separator).
// `next` is stock_settings.next_product_number (the number the NEXT product gets; 0/unset acts as 1).
export function previewCode(prefix, next, digits) {
  const n = Math.max(1, Number(next) || 1);
  const d = Math.min(10, Math.max(1, Math.trunc(Number(digits)) || 1));
  return String(prefix || "") + String(n).padStart(d, "0");
}

// Parses an integer text within [min, max]; returns null when invalid.
export function parseIntIn(text, min, max) {
  const s = String(text ?? "").trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}

// Validates the staff form. Returns an i18n key for the first problem, or "" when fine.
// f: {isNew, name, username, password, passwordConfirm, resetPassword, roles[], hub}
export function validateStaff(f) {
  if (!String(f.username || "").trim()) return "staff.err_username";
  if (!String(f.name || "").trim()) return "staff.err_name";
  if (!f.roles || !f.roles.length) return "staff.err_roles";
  const wantsPassword = f.isNew || f.resetPassword;
  if (wantsPassword) {
    if (String(f.password || "").length < 8) return "staff.err_password";
    if (f.password !== f.passwordConfirm) return "staff.err_password_match";
  }
  if (!f.roles.includes("admin") && !f.hub) return "err.hub_required";
  return "";
}
