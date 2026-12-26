import { errorText, tr } from "../lib/i18n.js";
import { badge, chips, emptyState, errorBox, icon, isPhone, itemName, loadingRow, pageHeader, qtyBadge, thumb } from "../lib/ui.js";
import { can, currentHub } from "../lib/nav.js";
import { variantLabel } from "../lib/pickerlogic.js";
import { loadHubs } from "../lib/historyView.js";
import { scanButton } from "../lib/scanner.js";
import { matchesLevel, stockLevel } from "../lib/viewlogic.js";

export function pageStock() {
  app.store.title = tr("app.name");
  const data = store({ loading: true, variants: [], hubs: [], stock: {}, q: "", hubFilter: "", level: "all", open: "", error: "" });

  async function load() {
    data.loading = true;
    data.error = "";
    try {
      const [hubs, variants, stock] = await Promise.all([
        loadHubs(),
        app.pb.collection("variants").getFullList({ filter: "active = true", sort: "code", expand: "product", requestKey: null }),
        app.pb.collection("stock").getFullList({ requestKey: null }),
      ]);
      const map = {};
      for (const s of stock) (map[s.variant] ||= {})[s.hub] = s.quantity || 0;
      data.hubs = hubs.sort((a, b) => (b.type === "main") - (a.type === "main") || a.name.localeCompare(b.name));
      data.variants = variants;
      data.stock = map;
    } catch (err) {
      if (!err.isAbort) data.error = errorText(err);
    }
    data.loading = false;
  }

  // hubs shown as columns: admin = all (optionally filtered), others = own hub only
  function columns() {
    if (!can.manageAdmin) {
      const own = currentHub();
      return own ? data.hubs.filter((h) => h.id === own.id) : data.hubs;
    }
    return data.hubFilter ? data.hubs.filter((h) => h.id === data.hubFilter) : data.hubs.filter((h) => h.active);
  }
  const qty = (v, h) => data.stock[v.id]?.[h.id] || 0;
  // undefined where the hub never had the item (that is not "out of stock")
  const cells = (v) => columns().map((h) => data.stock[v.id]?.[h.id]);
  const total = (v) => columns().reduce((n, h) => n + qty(v, h), 0);
  function searched() {
    const q = data.q.trim().toLowerCase();
    return q ? data.variants.filter((v) => (v.code + " " + variantLabel(v)).toLowerCase().includes(q)) : data.variants;
  }
  const rows = () => searched().filter((v) => matchesLevel(cells(v), data.level));
  const count = (level) => () => String(searched().filter((v) => matchesLevel(cells(v), level)).length);

  const item = (v) => t.span({ className: "ps-item" }, thumb({ product: v.expand?.product }), t.span({ className: "ps-row-main" }, itemName(variantLabel(v)), t.span({ className: "ps-code" }, v.code)));
  const cell = (v, h) => (data.stock[v.id]?.[h.id] === undefined ? t.span({ className: "ps-never" }, "–") : qtyBadge(qty(v, h)));

  function table(list, cols) {
    const showTotal = cols.length > 1;
    const sum = (h) => list.reduce((n, v) => n + qty(v, h), 0);
    return t.div({ className: "ps-table-wrap is-framed" }, t.table(
      { className: "ps-table" },
      t.thead({}, t.tr({},
        t.th({}, () => tr("common.item")),
        cols.map((h) => t.th({ className: "ps-num" }, h.name)),
        showTotal ? t.th({ className: "ps-num" }, () => tr("stock.total")) : "")),
      t.tbody({}, list.map((v) => t.tr({ rid: v.id },
        t.td({ className: "ps-cell-title" }, item(v)),
        cols.map((h) => t.td({ className: "ps-num" }, () => cell(v, h))),
        showTotal ? t.td({ className: "ps-num" }, t.strong({}, () => String(total(v)))) : ""))),
      t.tfoot({}, t.tr({},
        t.td({}, () => tr("home.units")),
        cols.map((h) => t.td({ className: "ps-num" }, String(sum(h)))),
        showTotal ? t.td({ className: "ps-num" }, String(cols.reduce((n, h) => n + sum(h), 0))) : "")),
    ));
  }

  // phones: one line per item; with several hubs a tap opens the count of each hub
  function phoneList(list, cols) {
    if (cols.length <= 1) {
      return t.ul({ className: "ps-rows is-card" }, list.map((v) => t.li({ rid: v.id, className: "ps-row" }, item(v), cols[0] ? cell(v, cols[0]) : "")));
    }
    const worst = (v) => (matchesLevel(cells(v), "out") ? "out" : matchesLevel(cells(v), "low") ? "low" : "ok");
    return t.ul({ className: "ps-rows is-card" }, list.map((v) => t.li({ rid: v.id },
      t.button({ type: "button", className: "ps-row", "aria-expanded": () => String(data.open === v.id), onclick: () => (data.open = data.open === v.id ? "" : v.id) },
        item(v),
        () => (worst(v) === "ok" ? "" : t.span({ className: "ps-dot is-" + worst(v), title: tr(worst(v) === "out" ? "home.out" : "home.low") })),
        t.strong({ className: "ps-num" }, () => String(total(v))),
        icon("ri-arrow-down-s-line ps-row-more")),
      () => (data.open === v.id ? t.ul({ className: "ps-kv is-inset" }, cols.map((h) => t.li({}, t.span({}, h.name), cell(v, h)))) : ""))));
  }

  function list() {
    if (data.loading && !data.variants.length) return loadingRow();
    const found = rows();
    if (!found.length) return emptyState(data.level === "all" ? "ri-stack-line" : "ri-checkbox-circle-line", data.level === "all" ? "stock.empty" : "stock.none_here");
    return isPhone() ? phoneList(found, columns()) : table(found, columns());
  }

  load();
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader("nav.stock",
        { sub: () => (!can.manageAdmin && currentHub() ? t.span({ className: "ps-hub-line" }, icon("ri-store-2-line"), t.span({}, currentHub().name)) : "") },
        () => (can.transfer ? t.a({ href: "#/stock/transfers", className: "btn ps-line-btn ps-wide-only" }, icon("ri-truck-line"), t.span({ className: "txt" }, () => tr("transfers.submit"))) : ""),
        () => (can.stockIn ? t.a({ href: "#/stock/in", className: "btn", title: () => tr("nav.stockin") }, icon("ri-inbox-archive-line"), t.span({ className: "txt" }, () => tr("nav.stockin"))) : "")),
      t.div(
        { className: "ps-toolbar" },
        t.div(
          { className: "ps-search-row ps-search" },
          t.i({ className: "ri-search-line ps-search-icon", ariaHidden: true }),
          t.input({ type: "search", enterKeyHint: "search", "aria-label": () => tr("products.search"), placeholder: () => tr("products.search"), value: () => data.q, oninput: (e) => (data.q = e.target.value) }),
          scanButton({ onCode: (code) => { data.q = code; } }),
        ),
        () =>
          can.manageAdmin
            ? t.select(
                { className: "ps-hubfilter", "aria-label": () => tr("stock.hub"), value: () => data.hubFilter, onchange: (e) => (data.hubFilter = e.target.value) },
                () => [t.option({ value: "", selected: () => data.hubFilter === "" }, tr("stock.all_hubs")), ...data.hubs.map((h) => t.option({ value: h.id, selected: () => data.hubFilter === h.id }, h.name))],
              )
            : "",
      ),
      chips([
        ["all", () => tr("stock.all"), count("all")],
        ["low", () => tr("home.low"), count("low")],
        ["out", () => tr("home.out"), count("out")],
      ], { value: () => data.level, onChange: (v) => (data.level = v), label: () => tr("stock.show") }),
      errorBox(() => data.error),
      () => list(),
    ),
  );
}
