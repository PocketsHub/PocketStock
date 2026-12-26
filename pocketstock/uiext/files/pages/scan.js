// Scan page: point the camera at a label (or type a code) and see the item, its price and its stock,
// with shortcuts to sell it, print its label or move it to another hub.
import { badge, emptyState, errorBox, icon, loadingRow, moneyText, pageHeader, panel, qtyBadge, thumb } from "../lib/ui.js";
import { tr, errorText } from "../lib/i18n.js";
import { can } from "../lib/nav.js";
import { formatMoney } from "../lib/money.js";
import { loadCurrency } from "../lib/reportview.js";
import { openScanner } from "../lib/scanner.js";
import { findByCode } from "../lib/lookup.js";
import { openLabelDesigner } from "../lib/labelDesigner.js";
import { labelItem } from "../lib/labels.js";
import { handOff } from "../lib/handoff.js";

let autoOpened = false; // open the camera by itself once per visit on touch phones

export function pageScan() {
  app.store.title = tr("nav.scan");
  const data = store({ currency: "", code: "", busy: false, error: "", found: null, stock: null, manual: "" });
  const money = (n) => formatMoney(n, data.currency);

  async function loadStock(variants) {
    if (!variants.length) return;
    try {
      const filter = variants.map((v) => `variant = "${v.id}"`).join(" || ");
      const recs = await app.pb.collection("stock").getFullList({ filter, expand: "hub", requestKey: null });
      const map = {};
      for (const r of recs) (map[r.variant] ||= []).push({ hub: r.expand?.hub?.name || r.hub, main: r.expand?.hub?.type === "main", quantity: r.quantity || 0 });
      for (const list of Object.values(map)) list.sort((a, b) => b.main - a.main || a.hub.localeCompare(b.hub));
      data.stock = map;
    } catch (err) {
      data.error = errorText(err); // the item still shows, with its stock unknown
    }
  }

  async function lookup(code) {
    data.code = code;
    data.error = "";
    data.found = null;
    data.stock = null; // unknown until loaded, which is not the same as 0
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
    const known = !!data.stock;
    const rows = data.stock?.[v.id] || [];
    const total = rows.reduce((n, r) => n + r.quantity, 0);
    const inactive = !v.active || (p && !p.active);
    const details = [v.name, v.size, v.color].filter(Boolean).join(" · ");
    // opens a page with this item already in its list
    const go = (target, href, name, key, cls = "ps-line-btn") =>
      t.a({ href, className: "btn " + cls, onclick: () => handOff(target, v) }, icon(name), t.span({ className: "txt" }, () => tr(key)));
    return t.section(
      { rid: v.id, className: "ps-panel ps-found" },
      t.div(
        { className: "ps-found-head" },
        thumb({ product: p, name: p?.name, large: true }),
        t.div(
          { className: "ps-row-main" },
          t.strong({ className: "ps-found-name" }, p?.name || ""),
          details ? t.span({ className: "ps-quiet" }, details) : "",
          t.span({ className: "ps-code" }, v.code),
          inactive ? badge(() => tr("common.inactive")) : "",
        ),
        t.strong({ className: "ps-found-price ps-num" }, () => moneyText(money(v.price), data.currency)),
      ),
      t.ul({ className: "ps-kv" },
        t.li({ className: "is-head" }, t.span({}, () => tr("scan.in_stock")), t.strong({ className: "ps-num" }, known ? String(total) : "–")),
        rows.length ? rows.map((r) => t.li({}, t.span({}, r.hub), qtyBadge(r.quantity))) : known ? t.li({ className: "ps-quiet" }, () => tr("scan.no_stock")) : ""),
      t.div(
        { className: "ps-found-actions" },
        can.sell && !inactive && (total > 0 || !known) ? go("sale", "#/stock/sale", "ri-shopping-bag-3-line", "scan.sell", "") : "",
        t.button({ type: "button", className: "btn ps-line-btn", onclick: () => openLabelDesigner([labelItem(v, p, money(v.price))]) },
          icon("ri-printer-line"), t.span({ className: "txt" }, () => tr("labels.print_label"))),
        can.transfer && !inactive && (total > 0 || !known) ? go("transfer", "#/stock/transfers", "ri-truck-line", "transfers.submit") : "",
      ),
    );
  }

  function result() {
    if (data.busy) return panel("", {}, loadingRow());
    if (data.error && !data.found) return errorBox(() => data.error)();
    if (!data.code) return emptyState("ri-qr-scan-2-line", "scan.page_hint");
    if (!data.found) {
      return emptyState("ri-search-line", "scan.not_found", { code: data.code },
        t.a({ href: "#/stock/products", className: "btn sm ps-line-btn" }, t.span({ className: "txt" }, () => tr("scan.search_products"))));
    }
    const list = data.found.variant ? [data.found.variant] : data.found.variants;
    return t.div(
      { className: "ps-stack" },
      errorBox(() => data.error),
      data.found.product && list.length > 1 ? t.p({ className: "ps-label" }, () => tr("scan.product_variants", { name: data.found.product.name, n: list.length })) : "",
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
      pageHeader("nav.scan"),
      t.div(
        { className: () => "ps-cols is-even ps-scan-page" + (data.code ? " has-result" : "") },
        t.section(
          { className: "ps-panel" },
          t.button({ type: "button", className: "ps-scan-stage", onclick: scan },
            t.span({ className: "ps-scan-corners", ariaHidden: true }, t.i({}), t.i({}), t.i({}), t.i({}), icon("ri-barcode-line")),
            t.span({ className: "btn ps-lime" }, icon("ri-qr-scan-2-line"), t.span({ className: "txt" }, () => tr(data.code ? "scan.again" : "scan.button")))),
          t.form(
            { className: "ps-scan-manual", onsubmit: (e) => { e.preventDefault(); const c = data.manual.trim(); if (c) lookup(c); } },
            t.input({ type: "text", autocomplete: "off", autocapitalize: "characters", spellcheck: false, enterKeyHint: "search", placeholder: () => tr("scan.type_code"), "aria-label": () => tr("scan.type_code"), value: () => data.manual, oninput: (e) => (data.manual = e.target.value) }),
            t.button({ type: "submit", className: "btn ps-line-btn", disabled: () => !data.manual.trim() }, t.span({ className: "txt" }, () => tr("scan.find"))),
          ),
        ),
        t.div({ className: "ps-scan-result", "aria-live": "polite" }, () => result()),
      ),
    ),
  );
}
