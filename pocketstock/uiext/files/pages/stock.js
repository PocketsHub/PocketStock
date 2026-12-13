import { tr, errorText } from "../lib/i18n.js";
import { can, currentHub } from "../lib/nav.js";
import { variantLabel } from "../lib/pickerlogic.js";
import { loadHubs } from "../lib/historyView.js";
import { scanButton } from "../lib/scanner.js";

export function pageStock() {
  app.store.title = tr("app.name");
  const data = store({ loading: true, variants: [], hubs: [], stock: {}, q: "", hubFilter: "", error: "" });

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
      data.hubs = hubs;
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
  function rows() {
    const q = data.q.trim().toLowerCase();
    if (!q) return data.variants;
    return data.variants.filter((v) => (v.code + " " + variantLabel(v)).toLowerCase().includes(q));
  }
  const qty = (v, h) => data.stock[v.id]?.[h.id] || 0;

  function table() {
    const cols = columns();
    const list = rows();
    if (!list.length) return t.p({ className: "txt-hint" }, () => tr("stock.empty"));
    const showTotal = cols.length > 1;
    return t.table(
      { className: "table ps-table ps-cards" },
      t.thead(
        {},
        t.tr(
          {},
          t.th({}, () => tr("products.code")),
          t.th({}, () => tr("products.name")),
          cols.map((h) => t.th({ className: "ps-num" }, h.name)),
          showTotal ? t.th({ className: "ps-num" }, () => tr("stock.total")) : "",
        ),
      ),
      t.tbody(
        {},
        list.map((v) =>
          t.tr(
            { rid: v.id },
            t.td({ className: "txt-code ps-cell-code", "html-data-label": () => tr("products.code") }, v.code),
            t.td({ className: "ps-cell-title", "html-data-label": () => tr("products.name") }, variantLabel(v)),
            cols.map((h) => t.td({ className: "ps-num" + (qty(v, h) === 0 ? " faded ps-zero" : ""), "html-data-label": h.name }, String(qty(v, h)))),
            showTotal ? t.td({ className: "ps-num ps-cell-total", "html-data-label": () => tr("stock.total") }, t.strong({}, String(cols.reduce((n, h) => n + qty(v, h), 0)))) : "",
          ),
        ),
      ),
    );
  }

  load();
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      t.header({ className: "page-header" }, t.h5({}, () => tr("nav.stock"))),
      t.div(
        { className: "ps-toolbar" },
        t.div(
          { className: "ps-search-row ps-search" },
          t.i({ className: "ri-search-line ps-search-icon", ariaHidden: true }),
          t.input({ type: "search", placeholder: () => tr("products.search"), value: () => data.q, oninput: (e) => (data.q = e.target.value) }),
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
      () => (data.error ? t.div({ className: "alert danger ps-error", role: "alert" }, data.error) : ""),
      () => (data.loading && !data.variants.length ? t.p({ className: "txt-hint" }, () => tr("common.loading")) : ""),
      t.div({ className: "ps-table-wrap" }, () => (data.loading && !data.variants.length ? "" : table())),
    ),
  );
}
