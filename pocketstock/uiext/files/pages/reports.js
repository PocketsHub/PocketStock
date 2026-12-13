import { tr, errorText } from "../lib/i18n.js";
import { pageHeader } from "../lib/ui.js";
import { can } from "../lib/nav.js";
import { formatMoney } from "../lib/money.js";
import { todayUTC, rangeError, reportQuery, normalizeReport } from "../lib/reportlogic.js";
import { loadCurrency, sellerName, dataTable } from "../lib/reportview.js";

export function pageReports() {
  app.store.title = tr("app.name");
  if (!can.reports) {
    return t.div({ className: "page ps-page" }, t.div({ className: "page-content" }, t.p({ className: "txt-hint" }, () => tr("common.not_allowed"))));
  }
  const today = todayUTC();
  const data = store({
    from: today, to: today, hub: "", hubs: [], currency: "", loading: false, error: "", used: null,
    report: normalizeReport(null),
  });
  const money = (n) => formatMoney(n, data.currency);
  let seq = 0;

  async function run() {
    const e = rangeError(data.from, data.to);
    if (e) {
      data.error = tr(e === "range" ? "reports.err_range" : "reports.err_dates");
      return;
    }
    const my = ++seq;
    data.loading = true;
    data.error = "";
    try {
      const res = await app.pb.send("/api/stock/reports/sales" + reportQuery(data.from, data.to, data.hub), { requestKey: null });
      if (my !== seq) return;
      data.report = normalizeReport(res);
      data.used = { from: data.from, to: data.to };
    } catch (err) {
      if (!err.isAbort && my === seq) data.error = errorText(err);
    }
    if (my === seq) data.loading = false;
  }
  async function init() {
    data.currency = await loadCurrency();
    try {
      data.hubs = await app.pb.collection("hubs").getFullList({ sort: "name", requestKey: null });
    } catch (_) { /* filter stays empty */ }
    run();
  }

  const tile = (label, value) =>
    t.div({ className: "ps-tile" }, t.small({ className: "txt-hint" }, label), t.strong({ className: "ps-num" }, value));
  const moneyCols = [
    { head: () => tr("reports.count"), cell: (r) => r.count, num: true },
    { head: () => tr("reports.gross"), cell: (r) => money(r.gross), num: true },
    { head: () => tr("reports.discounts"), cell: (r) => money(r.discounts), num: true },
    { head: () => tr("reports.net"), cell: (r) => money(r.net), num: true },
  ];
  const section = (title, cols, rows) =>
    t.section({ className: "ps-report-section" }, t.h6({}, title), () => (rows().length ? dataTable(cols, rows()) : t.p({ className: "txt-hint" }, () => tr("reports.empty"))));

  init();
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader("nav.reports"),
      t.form(
        { className: "ps-toolbar ps-filters", onsubmit: (e) => { e.preventDefault(); run(); } },
        t.label({ className: "ps-field" }, t.span({}, () => tr("reports.from")), t.input({ type: "date", value: () => data.from, oninput: (e) => (data.from = e.target.value) })),
        t.label({ className: "ps-field" }, t.span({}, () => tr("reports.to")), t.input({ type: "date", value: () => data.to, oninput: (e) => (data.to = e.target.value) })),
        t.label({ className: "ps-field" }, t.span({}, () => tr("reports.hub")),
          t.select({ className: "ps-hubfilter", onchange: (e) => (data.hub = e.target.value) },
            t.option({ value: "" }, () => tr("stock.all_hubs")),
            () => data.hubs.map((h) => t.option({ value: h.id, selected: () => data.hub === h.id }, h.name)))),
        t.button({ type: "submit", className: () => "btn" + (data.loading ? " loading" : ""), disabled: () => data.loading }, t.i({ className: "ri-play-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("reports.run"))),
      ),
      () => (data.error ? t.div({ className: "alert danger ps-error", role: "alert" }, data.error) : ""),
      () => (data.used ? t.p({ className: "txt-hint" }, () => tr("reports.range", data.used) + " · " + tr("reports.note")) : ""),
      t.div({ className: "ps-tiles" },
        () => tile(tr("reports.count"), String(data.report.totals.count)),
        () => tile(tr("reports.gross"), money(data.report.totals.gross)),
        () => tile(tr("reports.discounts"), money(data.report.totals.discounts)),
        () => tile(tr("reports.net"), money(data.report.totals.net))),
      section(() => tr("reports.by_hub"), [{ head: () => tr("reports.hub"), cell: (r) => r.hubName || r.hub }, ...moneyCols], () => data.report.byHub),
      section(() => tr("reports.by_day"), [{ head: () => tr("reports.day"), cell: (r) => r.day }, ...moneyCols], () => data.report.byDay),
      section(() => tr("reports.by_seller"), [{ head: () => tr("reports.seller"), cell: sellerName }, ...moneyCols], () => data.report.bySeller),
    ),
  );
}
