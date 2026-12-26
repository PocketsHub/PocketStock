import en from "../i18n/en.js";
import ar from "../i18n/ar.js";

// Must equal ErrorCodes in pocketstock/names.go (checked by TestUIExt_ErrorCodesInSync).
export const ERROR_CODES = [
  "insufficient_stock", "invalid_lines", "forbidden_role", "wrong_hub", "same_hub",
  "inactive_hub", "inactive_variant", "discount_too_high", "receipt_required",
  "sale_already_cancelled", "last_admin", "main_hub_exists", "main_hub_locked", "hub_in_use",
  "digits_locked", "invalid_prefix", "hub_required", "inactive_staff", "invalid_input", "not_found", "unauthorized",
  "staff_in_use", "price_too_low",
];

const dicts = { en, ar };
// reactive when the dashboard's `store` global exists, so `() => tr(...)` re-renders on language change
const state = typeof store === "function" ? store({ lang: "en" }) : { lang: "en" };

export function getLang() {
  return state.lang;
}

export function tr(key, params = {}) {
  return fill(dicts[state.lang]?.[key] ?? en[key] ?? key, params);
}
const fill = (text, params) => text.replace(/\{(\w+)\}/g, (m, name) => (params[name] !== undefined && params[name] !== null ? String(params[name]) : m));

// A text with a count. Its forms are separated by "|": "one|other" in English and
// "one|two|3 to 10|other" in Arabic, for example trn("common.units", 3) -> "3 units".
export function trn(key, n, params = {}) {
  const forms = (dicts[state.lang]?.[key] ?? en[key] ?? key).split("|");
  let i = n === 1 ? 0 : 1;
  if (forms.length > 2) i = n === 1 ? 0 : n === 2 ? 1 : n % 100 >= 3 && n % 100 <= 10 ? 2 : 3;
  return fill(forms[Math.min(i, forms.length - 1)], { ...params, n });
}

// Applies the language locally (no server write).
export function applyLang(lang) {
  if (!dicts[lang]) lang = "en";
  state.lang = lang;
  if (typeof app !== "undefined" && app.store) app.store.psLang = lang;
  if (typeof document !== "undefined") {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }
  try {
    localStorage.setItem("psLang", lang);
  } catch (_) { /* no storage */ }
}

// Applies the language and, for a signed-in staff member, saves it to their record.
export function setLang(lang) {
  applyLang(lang);
  const rec = typeof app !== "undefined" ? app.pb?.authStore?.record : null;
  if (rec?.collectionName === "staff" && rec.language !== state.lang) {
    return app.pb.collection("staff").update(rec.id, { language: state.lang }).catch((e) => console.warn("language save failed", e));
  }
}

// Translated label for a record field name, or the raw name when there is none.
export function fieldLabel(name) {
  return en["field." + name] ? tr("field." + name) : String(name);
}

// First PocketBase field validation error ({field: {code, message}}) -> {field, code}, or null.
export function fieldError(data) {
  if (!data || typeof data !== "object") return null;
  for (const [field, v] of Object.entries(data)) {
    if (v && typeof v === "object" && typeof v.code === "string") return { field, code: v.code };
  }
  return null;
}

export function errorText(err) {
  const code = err?.data?.code ?? err?.response?.data?.code;
  const params = err?.data?.params ?? err?.response?.data?.params ?? {};
  if (typeof code === "string" && (en["err." + code] || dicts[state.lang]["err." + code])) return tr("err." + code, params);
  const fe = fieldError(err?.response?.data);
  if (fe) return tr(fe.code === "validation_not_unique" ? "err.duplicate" : "err.invalid_field", { field: fieldLabel(fe.field) });
  return tr("err.generic");
}
