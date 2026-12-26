import { tr, errorText, getLang } from "../lib/i18n.js";
import { pageHeader } from "../lib/ui.js";
import { can, currentHub } from "../lib/nav.js";
import { formatMoney } from "../lib/money.js";
import { todayUTC, reportQuery, normalizeReport, summarizeStock, lowRows } from "../lib/reportlogic.js";
import { loadCurrency, dataTable } from "../lib/reportview.js";
import { variantLabel } from "../lib/pickerlogic.js";
import { quickColumns } from "../lib/navmodel.js";

function name() {
  const r = app.store.superuser;
  return r?.name || r?.username || r?.email || "";
}

// quick action tiles, filtered by role
function quickLinks() {
  const links = [
    ["#/stock/sale", "nav.sale", "ri-shopping-bag-3-line", () => can.sell],
    ["#/stock/scan", "nav.scan", "ri-qr-scan-2-line", () => true],
    ["#/stock/in", "nav.stockin", "ri-inbox-archive-line", () => can.stockIn],
    ["#/stock/transfers", "nav.transfers", "ri-truck-line", () => can.transfer],
    ["#/stock/levels", "nav.stock", "ri-stack-line", () => true],
    ["#/stock/sales", "nav.sales", "ri-file-list-3-line", () => can.sell || can.cancelSale],
    ["#/stock/labels", "nav.labels", "ri-barcode-box-line", () => true],
    ["#/stock/adjustments", "nav.adjustments", "ri-scales-3-line", () => can.adjust],
    ["#/stock/reports", "home.view_reports", "ri-line-chart-line", () => can.reports],
  ];
  const visible = () => links.filter((l) => l[3]());
  return t.div({ className: "ps-card" }, t.h6({}, () => tr("home.quick")),
    t.div({ className: "ps-quick", style: () => "--psQuickCols:" + quickColumns(visible().length) }, () => visible().map(([href, key, icon]) =>
      t.a({ href, className: "ps-quick-link" }, t.i({ className: icon, ariaHidden: true }), t.span({}, () => tr(key))))));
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
        t.div({ className: "ps-tile tone-accent" }, t.i({ className: "ri-money-dollar-circle-line ps-tile-icon", ariaHidden: true }), t.small({ className: "txt-hint" }, () => tr("reports.net")), t.strong({ className: "ps-num" }, () => money(data.report.totals.net))),
        t.div({ className: "ps-tile tone-success" }, t.i({ className: "ri-receipt-line ps-tile-icon", ariaHidden: true }), t.small({ className: "txt-hint" }, () => tr("reports.count")), t.strong({ className: "ps-num" }, () => String(data.report.totals.count)))),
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
  const tile = (label, value, cls = "", icon = "") => t.div({ className: "ps-tile " + cls }, icon ? t.i({ className: icon + " ps-tile-icon", ariaHidden: true }) : "", t.small({ className: "txt-hint" }, label), t.strong({ className: "ps-num" }, value));
  return t.div({},
    t.div({ className: "ps-card" },
      t.h6({}, () => tr("home.my_stock")),
      () => (data.error ? t.div({ className: "alert danger ps-error", role: "alert" }, data.error) : ""),
      () => (!currentHub() && !data.loading ? t.p({ className: "txt-hint" }, () => tr("home.no_hub")) : ""),
      t.div({ className: "ps-tiles" },
        () => tile(tr("home.units"), String(sum().units), "tone-accent", "ri-stack-line"),
        () => tile(tr("home.variants"), String(sum().variants), "tone-info", "ri-price-tag-3-line"),
        () => tile(tr("home.low"), String(sum().low), sum().low ? "tone-warning" : "", "ri-alarm-warning-line"),
        () => tile(tr("home.out"), String(sum().zero), sum().zero ? "tone-danger" : "", "ri-close-circle-line")),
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

function todayText() {
  try {
    return new Date().toLocaleDateString(getLang() === "ar" ? "ar" : "en", { weekday: "long", day: "numeric", month: "long", numberingSystem: "latn" });
  } catch (_) {
    return new Date().toDateString();
  }
}

export function pageHome() {
  app.store.title = tr("app.name");
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      t.div(
        { className: "ps-hero" },
        t.div(
          { className: "ps-hero-text" },
          t.small({ className: "ps-hero-date" }, () => todayText()),
          t.h4({ className: "ps-hero-title" }, () => tr("home.welcome", { name: name() })),
          () => (currentHub() ? t.span({ className: "ps-hero-hub" }, t.i({ className: "ri-store-2-line", ariaHidden: true }), t.span({}, () => tr("home.hub", { hub: currentHub().name }))) : ""),
        ),
        () => (can.sell
          ? t.a({ href: "#/stock/sale", className: "btn ps-hero-cta" }, t.i({ className: "ri-add-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("nav.sale")))
          : t.a({ href: "#/stock/scan", className: "btn ps-hero-cta" }, t.i({ className: "ri-qr-scan-2-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("nav.scan")))),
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
        pageHeader(navKey),
        t.p({ className: "ps-soon" }, () => tr("soon.title") + " - " + tr("soon.text")),
      ),
    );
  };
}
