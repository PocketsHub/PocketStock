import en from "../i18n/en.js";
import ar from "../i18n/ar.js";

// Must equal ErrorCodes in pocketstock/names.go (checked by TestUIExt_ErrorCodesInSync).
export const ERROR_CODES = [
  "insufficient_stock", "invalid_lines", "forbidden_role", "wrong_hub", "same_hub",
  "inactive_hub", "inactive_variant", "discount_too_high", "receipt_required",
  "sale_already_cancelled", "last_admin", "main_hub_exists", "main_hub_locked", "hub_in_use",
  "digits_locked", "invalid_prefix", "hub_required", "inactive_staff", "invalid_input", "not_found", "unauthorized",
  "staff_in_use",
];

const dicts = { en, ar };
// reactive when the dashboard's `store` global exists, so `() => tr(...)` re-renders on language change
const state = typeof store === "function" ? store({ lang: "en" }) : { lang: "en" };

export function getLang() {
  return state.lang;
}

export function tr(key, params = {}) {
  const text = dicts[state.lang]?.[key] ?? en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (m, name) => (params[name] !== undefined && params[name] !== null ? String(params[name]) : m));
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

export function errorText(err) {
  const code = err?.data?.code ?? err?.response?.data?.code;
  const params = err?.data?.params ?? err?.response?.data?.params ?? {};
  if (code && (en["err." + code] || dicts[state.lang]["err." + code])) return tr("err." + code, params);
  return tr("err.generic");
}
