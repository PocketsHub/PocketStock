import { errorText, tr, trn } from "../lib/i18n.js";
import { emptyState, errorBox, isPhone, kpi, moneyText, notAllowed, pageHeader, panel, segmented } from "../lib/ui.js";
import { can } from "../lib/nav.js";
import { formatMoney } from "../lib/money.js";
import { todayUTC, rangeError, reportQuery, normalizeReport } from "../lib/reportlogic.js";
import { loadCurrency, sellerName, dataTable } from "../lib/reportview.js";
import { fillDays, periodRange } from "../lib/viewlogic.js";
import { barList, dayChart } from "../lib/charts.js";
import { formatDay } from "../lib/historyView.js";

export function pageReports() {
  app.store.title = tr("app.name");
  if (!can.reports) {
    return t.div({ className: "page ps-page" }, t.div({ className: "page-content" }, pageHeader("nav.reports"), notAllowed()));
  }
  const today = todayUTC();
  const data = store({
    period: "week", ...periodRange("week", today), hub: "", hubs: [], currency: "", loading: false, error: "", used: null,
    report: normalizeReport(null),
  });
  const money = (n) => formatMoney(n, data.currency);
  const plain = (n) => formatMoney(n);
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
    const used = { from: data.from, to: data.to, hub: data.hub };
    try {
      const res = await app.pb.send("/api/stock/reports/sales" + reportQuery(used.from, used.to, used.hub), { requestKey: null });
      if (my !== seq) return;
      data.report = normalizeReport(res);
      data.used = used;
    } catch (err) {
      if (!err.isAbort && my === seq) data.error = errorText(err);
    }
    if (my === seq) data.loading = false;
  }
  async function init() {
    run();
    data.currency = await loadCurrency();
    try {
      data.hubs = await app.pb.collection("hubs").getFullList({ sort: "name", requestKey: null });
    } catch (_) { /* filter stays empty */ }
  }

  function setPeriod(p) {
    data.period = p;
    const range = periodRange(p, today);
    if (!range) return; // custom: the dates decide
    Object.assign(data, range);
    run();
  }
  // a complete date reloads the report by itself (while typing, a date input is empty or half done)
  function setDate(k, v) {
    data[k] = v;
    data.period = "custom";
    if (data.from && data.to) run();
  }

  const full = { day: "numeric", month: "short", year: "numeric" };
  const rangeText = () => {
    if (!data.used) return "";
    const { from, to, hub } = data.used;
    const where = hub ? data.hubs.find((h) => h.id === hub)?.name || "" : tr("stock.all_hubs");
    return (from === to ? formatDay(to, full) : formatDay(from, { day: "numeric", month: "short" }) + " – " + formatDay(to, full)) + tr("common.comma") + " " + where;
  };
  const totals = () => data.report.totals;
  const share = () => (totals().gross ? tr("reports.of_gross", { n: ((totals().discounts / totals().gross) * 100).toFixed(1) }) : tr("reports.no_discounts"));

  const cols = (first) => [
    first,
    { head: () => tr("reports.count"), cell: (r) => String(r.count), num: true },
    { head: () => tr("reports.gross"), cell: (r) => plain(r.gross), num: true },
    { head: () => tr("reports.discounts"), cell: (r) => plain(r.discounts), num: true },
    { head: () => tr("reports.net"), cell: (r) => t.strong({}, plain(r.net)), num: true },
  ];
  const foot = () => [tr("stock.total"), String(totals().count), plain(totals().gross), plain(totals().discounts), plain(totals().net)];
  const ranked = (rows) => [...rows].sort((a, b) => b.net - a.net);
  const hubNameOf = (r) => r.hubName || r.hub;

  // hubs and sellers: a table on wide screens, bars on phones
  const ranking = (key, headKey, name, rows) => (isPhone()
    ? panel(() => tr(key), {}, barList(ranked(rows).map((r) => ({ name: name(r), note: trn("reports.sales_n", r.count), value: r.net, text: money(r.net) }))))
    : panel(() => tr(key), { className: "is-flush" }, dataTable(cols({ head: () => tr(headKey), cell: name }), ranked(rows), foot())));

  const byDay = () => [...data.report.byDay].sort((a, b) => (a.day < b.day ? 1 : -1));
  const days = () => (isPhone()
    ? t.section({ className: "ps-section" }, t.div({ className: "ps-label" }, () => tr("reports.by_day")),
        t.ul({ className: "ps-rows is-card" }, byDay().map((r) => t.li({ className: "ps-row" },
          t.span({ className: "ps-row-main" }, t.strong({}, formatDay(r.day)), t.span({ className: "ps-row-sub" }, trn("reports.sales_n", r.count) + " · " + tr("reports.discounts_n", { n: plain(r.discounts) }))),
          t.strong({ className: "ps-num" }, plain(r.net))))))
    : panel(() => tr("reports.by_day"), { className: "is-flush" }, dataTable(cols({ head: () => tr("reports.day"), cell: (r) => formatDay(r.day) }), byDay(), foot())));

  function body() {
    if (!data.used) return "";
    const filled = fillDays(data.report.byDay, data.used.from, data.used.to);
    return t.div({ className: "ps-stack" },
      t.div({ className: "ps-kpis" },
        kpi({ label: tr("home.net"), value: moneyText(money(totals().net), data.currency), note: tr("reports.after_discounts") }),
        kpi({ label: tr("reports.count"), value: String(totals().count), note: totals().count ? tr("reports.average", { money: money(totals().net / totals().count) }) : "" }),
        kpi({ label: tr("reports.gross"), value: moneyText(money(totals().gross), data.currency), note: tr("reports.before_discounts") }),
        kpi({ label: tr("reports.discounts"), value: moneyText(money(totals().discounts), data.currency), note: share() })),
      !totals().count ? emptyState("ri-line-chart-line", "reports.empty") : [
        filled.length > 1
          ? panel(() => tr("reports.per_day"), { aside: t.span({ className: "ps-quiet ps-wide-only" }, rangeText()) },
              dayChart(filled.map((d) => ({ day: d.day, value: d.net })), {
                title: tr("reports.per_day"), format: money, axis: (v) => plain(v).replace(/\.00$/, ""),
                label: (d) => formatDay(d, filled.length > 7 || isPhone() ? { day: "numeric", month: filled.length > 7 ? "short" : undefined } : { weekday: "short", day: "numeric" }),
              }))
          : "",
        t.div({ className: "ps-cols is-even" }, ranking("reports.by_hub", "reports.hub", hubNameOf, data.report.byHub), ranking("reports.by_seller", "reports.seller", sellerName, data.report.bySeller)),
        days(),
      ],
      t.p({ className: "ps-foot-note" }, () => tr("reports.note")));
  }

  init();
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader("nav.reports", { sub: () => (isPhone() ? rangeText() : "") }),
      t.div(
        { className: "ps-toolbar ps-filters" },
        segmented([
          ["today", () => tr("common.today")],
          ["week", () => tr("reports.days_7")],
          ["month", () => tr("reports.days_30")],
          ["custom", () => tr("reports.custom")],
        ], { value: () => data.period, onChange: setPeriod, label: () => tr("reports.period") }),
        t.div({ className: "ps-filter-fields" },
          () => (!isPhone() || data.period === "custom"
            ? [
                t.label({ className: "ps-field" }, t.span({}, () => tr("reports.from")), t.input({ type: "date", max: today, value: () => data.from, onchange: (e) => setDate("from", e.target.value) })),
                t.label({ className: "ps-field" }, t.span({}, () => tr("reports.to")), t.input({ type: "date", max: today, value: () => data.to, onchange: (e) => setDate("to", e.target.value) })),
              ]
            : ""),
          t.label({ className: "ps-field is-hub" }, t.span({}, () => tr("reports.hub")),
            t.select({ onchange: (e) => { data.hub = e.target.value; run(); } },
              t.option({ value: "" }, () => tr("stock.all_hubs")),
              () => data.hubs.map((h) => t.option({ value: h.id, selected: () => data.hub === h.id }, h.name))))),
      ),
      errorBox(() => data.error),
      t.div({ className: () => "ps-report" + (data.loading ? " is-loading" : "") }, () => body()),
    ),
  );
}
