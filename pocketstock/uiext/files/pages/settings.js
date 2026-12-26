import { tr, errorText } from "../lib/i18n.js";
import { errorBox, icon, loadingRow, notAllowed, pageHeader, panel } from "../lib/ui.js";
import { can } from "../lib/nav.js";
import { field } from "../lib/historyView.js";
import { normalizePrefix, previewCode, parseIntIn, PRODUCT_DIGITS, VARIANT_DIGITS } from "../lib/adminlogic.js";

export function pageSettings() {
  app.store.title = tr("app.name");
  const data = store({
    loading: true, id: "", prefix: "", productDigits: "4", variantDigits: "2", next: 1, maxDiscount: "0", currency: "",
    hasProducts: false, saving: false, error: "",
  });

  async function load() {
    data.loading = true;
    try {
      const s = await app.pb.collection("stock_settings").getFirstListItem("", { requestKey: null });
      const p = await app.pb.collection("products").getList(1, 1, { requestKey: null });
      Object.assign(data, {
        id: s.id, prefix: s.code_prefix || "", productDigits: String(s.product_digits ?? 4), variantDigits: String(s.variant_digits ?? 2),
        next: s.next_product_number || 1, maxDiscount: String(s.max_discount_percent ?? 0), currency: s.currency || "", hasProducts: p.totalItems > 0,
      });
    } catch (err) {
      if (!err.isAbort) data.error = errorText(err);
    }
    data.loading = false;
  }

  async function save() {
    if (data.saving) return;
    data.error = "";
    const pd = parseIntIn(data.productDigits, ...PRODUCT_DIGITS);
    const vd = parseIntIn(data.variantDigits, ...VARIANT_DIGITS);
    const md = parseIntIn(data.maxDiscount, 0, 100);
    if (pd === null) {
      data.error = tr("settings.err_product_digits");
      return;
    }
    if (vd === null) {
      data.error = tr("settings.err_variant_digits");
      return;
    }
    if (md === null) {
      data.error = tr("settings.err_discount");
      return;
    }
    data.saving = true;
    try {
      const body = { code_prefix: data.prefix, max_discount_percent: md, currency: data.currency.trim() };
      if (!data.hasProducts) Object.assign(body, { product_digits: pd, variant_digits: vd }); // never send next_product_number
      await app.pb.collection("stock_settings").update(data.id, body);
      app.toasts.success(tr("settings.saved"));
      await load();
    } catch (err) {
      data.error = errorText(err);
    }
    data.saving = false;
  }

  const numInput = (get, set, extra = {}) =>
    t.input({ type: "text", inputMode: "numeric", value: get, oninput: (e) => set(e.target.value), ...extra });

  const label = (key) => ({ "aria-label": () => tr(key) });

  function formView() {
    return t.form(
      { className: "ps-form ps-settings", onsubmit: (e) => { e.preventDefault(); save(); } },
      panel(() => tr("settings.codes"), {},
        t.div({ className: "ps-row2" },
          field(
            "settings.prefix",
            t.input({
              type: "text", maxLength: 10, autocapitalize: "characters", dir: "ltr", ...label("settings.prefix"), value: () => data.prefix,
              oninput: (e) => { data.prefix = normalizePrefix(e.target.value); e.target.value = data.prefix; },
            }),
          ),
          t.div({ className: "ps-preview" },
            t.span({}, () => tr("settings.next_code")),
            t.strong({ className: "ps-code is-large" }, () => previewCode(data.prefix, data.next, parseIntIn(data.productDigits, ...PRODUCT_DIGITS) ?? 1)))),
        t.div({ className: "ps-row2" },
          field("settings.product_digits", numInput(() => data.productDigits, (v) => (data.productDigits = v), { disabled: () => data.hasProducts, ...label("settings.product_digits") })),
          field("settings.variant_digits", numInput(() => data.variantDigits, (v) => (data.variantDigits = v), { disabled: () => data.hasProducts, ...label("settings.variant_digits") }))),
        () => (data.hasProducts ? t.p({ className: "ps-note is-quiet" }, icon("ri-lock-line"), t.span({}, () => tr("settings.digits_locked"))) : "")),
      panel(() => tr("nav.group_sell"), {},
        t.div({ className: "ps-row2" },
          field("settings.max_discount", numInput(() => data.maxDiscount, (v) => (data.maxDiscount = v), label("settings.max_discount")), t.small({ className: "ps-quiet" }, () => tr("settings.max_discount_note"))),
          field("settings.currency", t.input({ type: "text", ...label("settings.currency"), value: () => data.currency, oninput: (e) => (data.currency = e.target.value) })))),
      errorBox(() => data.error),
      t.div(
        { className: "ps-actions" },
        t.button({ type: "submit", className: () => "btn" + (data.saving ? " loading" : ""), disabled: () => data.saving }, icon("ri-check-line"), t.span({ className: "txt" }, () => tr("common.save"))),
      ),
    );
  }

  function body() {
    if (!can.manageAdmin) return notAllowed();
    load();
    return () => (data.id ? formView() : data.loading ? loadingRow() : errorBox(() => data.error)());
  }

  return t.div(
    { className: "page ps-page" },
    t.div({ className: "page-content" }, pageHeader("nav.settings"), body()),
  );
}
