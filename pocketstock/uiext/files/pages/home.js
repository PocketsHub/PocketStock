import { tr, errorText } from "../lib/i18n.js";
import { can, currentHub } from "../lib/nav.js";
import { formatMoney } from "../lib/money.js";
import { todayUTC, reportQuery, normalizeReport, summarizeStock, lowRows } from "../lib/reportlogic.js";
import { loadCurrency, dataTable } from "../lib/reportview.js";
import { variantLabel } from "../lib/pickerlogic.js";

function name() {
  const r = app.store.superuser;
  return r?.name || r?.username || r?.email || "";
}

// quick action links, filtered by role
function quickLinks() {
  const links = [
    ["#/stock/sale", "nav.sale", () => can.sell],
    ["#/stock/in", "nav.stockin", () => can.stockIn],
    ["#/stock/transfers", "nav.transfers", () => can.transfer],
    ["#/stock/levels", "nav.stock", () => true],
    ["#/stock/sales", "nav.sales", () => true],
    ["#/stock/adjustments", "nav.adjustments", () => can.adjust],
    ["#/stock/reports", "home.view_reports", () => can.reports],
  ];
  return t.div({ className: "ps-card" }, t.h6({}, () => tr("home.quick")),
    t.div({ className: "ps-quick" }, () => links.filter((l) => l[2]()).map(([href, key]) => t.a({ href, className: "btn transparent" }, () => tr(key)))));
}

function adminView() {
  const today = todayUTC();
  const data = store({ loading: true, error: "", currency: "", report: normalizeReport(null) });
  (async () => {
    try {
      data.currency = await loadCurrency();
      data.report = normalizeReport(await app.pb.send("/api/stock/reports/sales" + reportQuery(today, today, ""), { requestKey: null }));
    } catch (err) {
      if (!err.isAbort) data.error = errorText(err);
    }
    data.loading = false;
  })();
  const money = (n) => formatMoney(n, data.currency);
  return t.div({},
    t.div({ className: "ps-card" },
      t.h6({}, () => tr("home.net_by_hub")),
      t.p({ className: "txt-hint" }, () => tr("home.today", { date: today })),
      () => (data.error ? t.div({ className: "alert danger ps-error", role: "alert" }, data.error) : ""),
      () => (data.loading ? t.p({ className: "txt-hint" }, () => tr("common.loading")) : ""),
      t.div({ className: "ps-tiles" },
        t.div({ className: "ps-tile" }, t.small({ className: "txt-hint" }, () => tr("reports.net")), t.strong({ className: "ps-num" }, () => money(data.report.totals.net))),
        t.div({ className: "ps-tile" }, t.small({ className: "txt-hint" }, () => tr("reports.count")), t.strong({ className: "ps-num" }, () => String(data.report.totals.count)))),
      () => (!data.loading && !data.error && !data.report.byHub.length ? t.p({ className: "txt-hint" }, () => tr("reports.empty")) : ""),
      () => (data.report.byHub.length
        ? dataTable([
            { head: () => tr("reports.hub"), cell: (r) => r.hubName || r.hub },
            { head: () => tr("reports.count"), cell: (r) => r.count, num: true },
            { head: () => tr("reports.net"), cell: (r) => money(r.net), num: true },
          ], data.report.byHub)
        : "")),
    quickLinks());
}

function staffView() {
  const data = store({ loading: true, error: "", rows: [] });
  (async () => {
    try {
      data.rows = await app.pb.collection("stock").getFullList({ expand: "variant.product", requestKey: null });
    } catch (err) {
      if (!err.isAbort) data.error = errorText(err);
    }
    data.loading = false;
  })();
  const sum = () => summarizeStock(data.rows);
  const tile = (label, value, cls = "") => t.div({ className: "ps-tile " + cls }, t.small({ className: "txt-hint" }, label), t.strong({ className: "ps-num" }, value));
  return t.div({},
    t.div({ className: "ps-card" },
      t.h6({}, () => tr("home.my_stock")),
      () => (data.error ? t.div({ className: "alert danger ps-error", role: "alert" }, data.error) : ""),
      () => (!currentHub() && !data.loading ? t.p({ className: "txt-hint" }, () => tr("home.no_hub")) : ""),
      t.div({ className: "ps-tiles" },
        () => tile(tr("home.units"), String(sum().units)),
        () => tile(tr("home.variants"), String(sum().variants)),
        () => tile(tr("home.low"), String(sum().low)),
        () => tile(tr("home.out"), String(sum().zero))),
      t.h6({}, () => tr("home.low_list")),
      () => {
        const low = lowRows(data.rows);
        if (data.loading) return t.p({ className: "txt-hint" }, () => tr("common.loading"));
        if (!low.length) return t.p({ className: "txt-hint" }, () => tr("home.all_good"));
        return dataTable([
          { head: () => tr("adjustments.variant"), cell: (r) => (r.expand?.variant ? r.expand.variant.code + " " + variantLabel(r.expand.variant) : r.variant) },
          { head: () => tr("stock.total"), cell: (r) => r.quantity || 0, num: true },
        ], low);
      }),
    quickLinks());
}

export function pageHome() {
  app.store.title = tr("app.name");
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      t.header({ className: "page-header" }, t.h5({}, () => tr("nav.home"))),
      t.div(
        { className: "ps-card" },
        t.p({ className: "txt-lg" }, () => tr("home.welcome", { name: name() })),
        t.p({ className: "txt-hint" }, () => (currentHub() ? tr("home.hub", { hub: currentHub().name }) : "")),
      ),
      () => (can.reports ? adminView() : staffView()),
    ),
  );
}

// Placeholder used by pages that later tasks implement.
export function pageSoon(navKey) {
  return () => {
    app.store.title = tr("app.name");
    return t.div(
      { className: "page ps-page" },
      t.div(
        { className: "page-content" },
        t.header({ className: "page-header" }, t.h5({}, () => tr(navKey))),
        t.p({ className: "ps-soon" }, () => tr("soon.title") + " - " + tr("soon.text")),
      ),
    );
  };
}
