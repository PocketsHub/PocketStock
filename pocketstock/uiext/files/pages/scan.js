// Scan page: point the camera at a label (or type a code) and see the item, its price and its stock,
// with a shortcut to print its label. Read-only.
import { tr, errorText } from "../lib/i18n.js";
import { formatMoney } from "../lib/money.js";
import { loadCurrency } from "../lib/reportview.js";
import { openScanner } from "../lib/scanner.js";
import { findByCode } from "../lib/lookup.js";
import { openLabelDesigner } from "../lib/labelDesigner.js";
import { labelItem } from "../lib/labels.js";

let autoOpened = false; // open the camera by itself once per visit on touch phones

export function pageScan() {
  app.store.title = tr("nav.scan");
  const data = store({ currency: "", code: "", busy: false, error: "", found: null, stock: {}, manual: "" });
  const money = (n) => formatMoney(n, data.currency);

  async function loadStock(variants) {
    if (!variants.length) return;
    try {
      const filter = variants.map((v) => `variant = "${v.id}"`).join(" || ");
      const recs = await app.pb.collection("stock").getFullList({ filter, expand: "hub", requestKey: null });
      const map = {};
      for (const r of recs) (map[r.variant] ||= []).push({ hub: r.expand?.hub?.name || r.hub, quantity: r.quantity || 0 });
      data.stock = map;
    } catch (_) {
      data.stock = {};
    }
  }

  async function lookup(code) {
    data.code = code;
    data.error = "";
    data.found = null;
    data.stock = {};
    data.busy = true;
    try {
      const found = await findByCode(code, { includeInactive: true });
      data.found = found;
      if (found) await loadStock(found.variant ? [found.variant] : found.variants);
    } catch (err) {
      data.error = errorText(err);
    }
    data.busy = false;
  }

  const scan = () => openScanner({ onCode: lookup });

  function variantCard(v) {
    const p = v.expand?.product;
    const rows = data.stock[v.id] || [];
    const total = rows.reduce((n, r) => n + r.quantity, 0);
    const inactive = !v.active || (p && !p.active);
    return t.div(
      { rid: v.id, className: "ps-card ps-item-card" },
      t.div(
        { className: "ps-item-head" },
        p?.image
          ? t.img({ className: "ps-item-img", alt: "", src: app.pb.files.getURL(p, p.image, { thumb: "100x100" }) })
          : t.div({ className: "ps-item-img ps-item-img-empty", ariaHidden: true }, t.i({ className: "ri-t-shirt-line" })),
        t.div(
          { className: "ps-item-main" },
          t.strong({ className: "ps-item-name" }, p?.name || ""),
          [v.name, v.size, v.color].filter(Boolean).length ? t.span({ className: "txt-hint" }, [v.name, v.size, v.color].filter(Boolean).join(" · ")) : "",
          t.span({ className: "ps-code txt-code" }, v.code),
          inactive ? t.span({ className: "label warning" }, () => tr("products.inactive")) : "",
        ),
        t.strong({ className: "ps-item-price ps-num" }, () => money(v.price)),
      ),
      t.div(
        { className: "ps-item-stock" },
        t.div({ className: "ps-item-stock-head" }, t.span({}, () => tr("scan.in_stock")), t.strong({ className: "ps-num" }, String(total))),
        rows.length
          ? t.ul({ className: "ps-kv" }, rows.map((r) => t.li({}, t.span({}, r.hub), t.span({ className: "ps-num" + (r.quantity ? "" : " faded") }, String(r.quantity)))))
          : t.p({ className: "txt-hint" }, () => tr("scan.no_stock")),
      ),
      t.div(
        { className: "ps-item-actions" },
        t.button({ type: "button", className: "btn secondary", onclick: () => openLabelDesigner([labelItem(v, p, money(v.price))]) },
          t.i({ className: "ri-barcode-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("labels.print_label"))),
      ),
    );
  }

  function result() {
    if (data.busy) return t.div({ className: "ps-card" }, t.span({ className: "loader sm" }), " ", t.span({ className: "txt-hint" }, () => tr("common.loading")));
    if (data.error) return t.div({ className: "alert danger ps-error", role: "alert" }, data.error);
    if (!data.code) return "";
    if (!data.found) {
      return t.div({ className: "ps-card ps-empty-state" },
        t.i({ className: "ri-error-warning-line", ariaHidden: true }),
        t.p({}, () => tr("scan.not_found", { code: data.code })),
        t.a({ href: "#/stock/products", className: "btn transparent sm" }, () => tr("scan.search_products")));
    }
    const list = data.found.variant ? [data.found.variant] : data.found.variants;
    return t.div(
      { className: "ps-results-list" },
      data.found.product && list.length > 1 ? t.p({ className: "txt-hint" }, () => tr("scan.product_variants", { name: data.found.product.name, n: list.length })) : "",
      list.map(variantCard),
    );
  }

  (async () => {
    data.currency = await loadCurrency();
  })();
  if (!autoOpened && window.matchMedia?.("(pointer: coarse)").matches) {
    autoOpened = true;
    setTimeout(scan, 150);
  }

  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      t.header({ className: "page-header" }, t.h5({}, () => tr("nav.scan"))),
      t.div(
        { className: "ps-card ps-scan-hero" },
        t.button({ type: "button", className: "ps-scan-big", onclick: scan },
          t.i({ className: "ri-qr-scan-2-line", ariaHidden: true }),
          t.span({}, () => tr("scan.start"))),
        t.p({ className: "txt-hint" }, () => tr("scan.page_hint")),
        t.form(
          { className: "ps-scan-manual", onsubmit: (e) => { e.preventDefault(); const c = data.manual.trim(); if (c) lookup(c); } },
          t.input({ type: "text", autocomplete: "off", autocapitalize: "characters", spellcheck: false, placeholder: () => tr("scan.type_code"), "aria-label": () => tr("scan.type_code"), value: () => data.manual, oninput: (e) => (data.manual = e.target.value) }),
          t.button({ type: "submit", className: "btn secondary", disabled: () => !data.manual.trim() }, t.span({ className: "txt" }, () => tr("scan.find"))),
        ),
      ),
      () => result(),
    ),
  );
}
