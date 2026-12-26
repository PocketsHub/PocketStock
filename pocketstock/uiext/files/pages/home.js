import { tr, trn, getLang, errorText } from "../lib/i18n.js";
import { avatar, badge, delta, emptyState, errorBox, icon, isPhone, itemName, kpi, loadingRow, moneyText, pageHeader, panel, qtyBadge, thumb } from "../lib/ui.js";
import { can, currentHub } from "../lib/nav.js";
import { formatMoney } from "../lib/money.js";
import { LOW_STOCK, todayUTC, reportQuery, normalizeReport, summarizeStock, lowRows } from "../lib/reportlogic.js";
import { loadCurrency, dataTable } from "../lib/reportview.js";
import { variantLabel } from "../lib/pickerlogic.js";
import { visibleGroups, quickColumns } from "../lib/navmodel.js";
import { addDays, fillDays, firstName, greetingKey, percentChange, stockLevel } from "../lib/viewlogic.js";
import { barList, dayChart, sparkline } from "../lib/charts.js";
import { formatDay } from "../lib/historyView.js";
import { installBanner } from "../lib/installui.js";

const userName = () => {
  const r = app.store.superuser;
  return r?.name || r?.username || r?.email || "";
};

// a sentence with one value in bold: rich("home.story", "money", "8 460.00 MAD", {...})
function rich(key, slot, value, params) {
  const [before, after = ""] = tr(key, params).split(`{${slot}}`);
  return [before, t.strong({ className: "ps-num" }, value), after];
}

function ago(created) {
  const min = Math.round((new Date(String(created).replace(" ", "T")) - Date.now()) / 60000);
  const f = new Intl.RelativeTimeFormat(getLang() === "ar" ? "ar-u-nu-latn" : "en", { numeric: "auto" });
  if (min > -60) return f.format(Math.min(0, min), "minute");
  return min > -1440 ? f.format(Math.round(min / 60), "hour") : f.format(Math.round(min / 1440), "day");
}

const greeting = () => tr(greetingKey(new Date().getHours()), { name: firstName(userName()) });

// the phone's avatar opens the More sheet (account, language, theme)
const meButton = () => t.button(
  { type: "button", className: "ps-me", title: () => tr("more.account"), "aria-label": () => tr("more.account"), onclick: () => document.dispatchEvent(new Event("ps:more")) },
  avatar(userName(), "is-large"));

const tile = ([href, key, name], primary) =>
  t.a({ href, className: "ps-tile" + (primary ? " is-primary" : "") }, icon(name), t.span({}, () => tr(key)));

// everything this role can open, except Home itself and the pages of the Management group
function quickActions() {
  const links = visibleGroups(can).flatMap((g) => (g.key === "nav.group_admin" ? [] : g.items)).filter((i) => i.href !== "#/stock" && i.href !== "#/stock/products");
  return links.map((i) => [i.href, i.key, i.icon]);
}

const lowItem = (r) => {
  const v = r.expand?.variant;
  return { label: v ? variantLabel(v) : r.variant, code: v?.code || "", product: v?.expand?.product, hub: r.expand?.hub?.name || "", quantity: r.quantity || 0 };
};
const lowCell = (r) => t.span({ className: "ps-item" }, thumb({ product: r.product }), t.span({ className: "ps-row-main" }, itemName(r.label), t.span({ className: "ps-code" }, r.code)));
const lowList = (rows) => t.ul({ className: "ps-rows is-card" }, rows.map((r) => t.li({ className: "ps-row" }, lowCell(r), qtyBadge(r.quantity))));
const seeStock = () => t.a({ href: "#/stock/levels", className: "ps-link" }, () => tr("home.see_stock"), icon("ri-arrow-right-s-line"));

/* ------------------------------------------------------------------ administrators */

function adminView() {
  const today = todayUTC();
  const from = addDays(today, -6);
  const data = store({
    loading: true, error: "", currency: "", today: normalizeReport(null), week: normalizeReport(null),
    low: [], lowCount: 0, outCount: 0, last: null,
  });
  const report = (a, b) => app.pb.send("/api/stock/reports/sales" + reportQuery(a, b, ""), { requestKey: null }).then(normalizeReport);
  const live = "variant.active = true && variant.product.active = true && hub.active = true";

  (async () => {
    try {
      const [currency, week, day] = await Promise.all([loadCurrency(), report(from, today), report(today, today)]);
      Object.assign(data, { currency, week, today: day });
    } catch (err) {
      if (!err.isAbort) data.error = errorText(err);
    }
    data.loading = false;
  })();
  // the rest is extra: when it can't load, the page simply doesn't show it
  (async () => {
    try {
      const rows = await app.pb.collection("stock").getFullList({ filter: `quantity <= ${LOW_STOCK} && ${live}`, sort: "quantity", expand: "variant.product,hub", requestKey: null });
      // items, not rows: one item can be low in two hubs (the same counts as the Stock levels filters)
      const items = (level) => new Set(rows.filter((r) => stockLevel(r.quantity) === level).map((r) => r.variant)).size;
      Object.assign(data, { low: rows.slice(0, 6).map(lowItem), lowCount: items("low"), outCount: items("out") });
    } catch (_) { /* no low-stock notice */ }
  })();
  (async () => {
    try {
      const s = (await app.pb.collection("sales").getList(1, 1, { sort: "-created", filter: 'status = "completed"', requestKey: null })).items[0];
      if (s) data.last = { created: s.created, hub: (await app.pb.collection("hubs").getOne(s.hub, { requestKey: null })).name };
    } catch (_) { /* no "last sale" line */ }
  })();

  const money = (n) => formatMoney(n, data.currency);
  const days = () => fillDays(data.week.byDay, from, today);
  const yesterday = () => days()[5] || { net: 0, count: 0 };
  const ranked = () => [...data.today.byHub].sort((a, b) => b.net - a.net);
  const attention = () => data.lowCount + data.outCount;

  const story = () => {
    if (data.loading) return tr("common.loading");
    if (data.error) return ""; // the box below says why: "no sales" would be wrong
    const { count, net } = data.today.totals;
    if (!count) return tr("home.story_none");
    const leader = ranked().length > 1 ? " " + tr("home.story_leader", { hub: ranked()[0].hubName }) : "";
    return [...rich("home.story", "money", money(net), { sales: trn("reports.sales_n", count) }), leader];
  };

  const banner = () => {
    if (!attention()) return "";
    const title = data.lowCount ? trn("home.low_n", data.lowCount) : trn("home.out_n", data.outCount);
    const sub = data.lowCount && data.outCount ? trn("home.out_also", data.outCount) : tr("home.low_hint");
    const text = [icon("ri-alert-line"), t.span({ className: "ps-row-main" }, t.strong({}, title), t.span({ className: "ps-row-sub" }, sub))];
    return isPhone()
      ? t.a({ href: "#/stock/levels", className: "ps-banner" }, text, icon("ri-arrow-right-s-line ps-row-more"))
      : t.div({ className: "ps-banner" }, text, t.a({ href: "#/stock/transfers", className: "btn sm" }, t.span({ className: "txt" }, () => tr("home.transfer_stock"))));
  };

  const versus = (now, before) => [delta(percentChange(now, before)), t.span({}, " " + tr("home.vs_yesterday"))];
  // no sales numbers (rather than zeros) until they are loaded, or when they can't be
  const wait = (label) => kpi({ label, value: "–" });
  const sales = [
    () => data.loading || data.error ? wait(tr("home.net_today")) : kpi({ label: tr("home.net_today"), value: moneyText(money(data.today.totals.net), data.currency), note: versus(data.today.totals.net, yesterday().net), extra: sparkline(days().map((d) => d.net)) }),
    () => data.loading || data.error ? wait(tr("home.sales_today")) : kpi({ label: tr("home.sales_today"), value: String(data.today.totals.count), note: versus(data.today.totals.count, yesterday().count), extra: sparkline(days().map((d) => d.count)) }),
  ];
  const stockKpis = [
    () => kpi({ label: tr("home.low"), value: String(data.lowCount), note: tr("home.low_note", { n: LOW_STOCK }) }),
    () => kpi({ label: tr("home.out"), value: String(data.outCount), note: data.low.filter((r) => r.quantity <= 0).slice(0, 2).map((r) => r.label.split(" · ")[0] + tr("common.comma") + " " + r.hub).join(" · ") }),
  ];

  const byHub = () => data.error ? "" : panel(() => tr("home.by_hub"), { aside: t.a({ href: "#/stock/reports", className: "ps-link" }, () => tr("nav.reports"), icon("ri-arrow-right-s-line")) },
    () => (data.loading ? loadingRow() : ranked().length
      ? barList(ranked().map((r) => ({ name: r.hubName || r.hub, note: trn("reports.sales_n", r.count), value: r.net, text: money(r.net) })))
      : emptyState("ri-shopping-bag-3-line", "home.story_none")));

  const weekChart = () => data.error ? "" : panel(() => tr("home.week"), { aside: t.span({ className: "ps-quiet ps-num" }, () => tr("home.in_all", { total: money(data.week.totals.net) })) },
    () => dayChart(days().map((d) => ({ day: d.day, value: d.net })), {
      title: tr("home.week"), label: (d) => formatDay(d, { weekday: "short", day: "numeric" }), format: money, axis: (v) => formatMoney(v).replace(/\.00$/, ""),
    }));

  const lowPanel = () => (data.low.length
    ? panel(() => tr("home.low_list"), { aside: seeStock(), className: "is-flush" }, dataTable([
        { head: () => tr("common.item"), cell: lowCell },
        { head: () => tr("stock.hub"), cell: (r) => r.hub },
        { head: () => tr("home.left"), cell: (r) => qtyBadge(r.quantity), num: true },
      ], data.low))
    : panel(() => tr("home.low_list"), { aside: seeStock() }, emptyState("ri-checkbox-circle-line", "home.all_good")));

  return t.div({ className: "ps-stack" },
    t.header({ className: "ps-head ps-home-head" },
      t.div({ className: "ps-head-text" },
        () => (data.last && !isPhone() ? t.div({ className: "ps-last-sale" }, badge(() => tr("home.last_sale", { when: ago(data.last.created), hub: data.last.hub }), "ok", { icon: "ri-check-line" })) : ""),
        t.h1({}, greeting),
        t.p({ className: "ps-head-sub" }, story)),
      () => (isPhone() ? meButton() : t.div({ className: "ps-head-actions" },
        t.a({ href: "#/stock/reports", className: "btn ps-line-btn" }, icon("ri-line-chart-line"), t.span({ className: "txt" }, () => tr("home.view_reports"))),
        t.a({ href: "#/stock/sale", className: "btn" }, icon("ri-add-line"), t.span({ className: "txt" }, () => tr("nav.sale")))))),
    errorBox(() => data.error),
    installBanner(),
    banner,
    () => (isPhone()
      ? t.div({ className: "ps-stack" },
          t.div({ className: "ps-kpis" }, sales),
          byHub,
          t.div({ className: "ps-tiles" }, tile(["#/stock/sale", "nav.sale", "ri-shopping-bag-3-line"], true), tile(["#/stock/reports", "nav.reports", "ri-line-chart-line"])))
      : t.div({ className: "ps-stack" },
          t.div({ className: "ps-kpis" }, sales, stockKpis),
          () => (data.error ? "" : t.div({ className: "ps-cols" }, weekChart(), byHub())),
          t.div({ className: "ps-cols" }, lowPanel, panel(() => tr("home.quick"), {}, t.div({ className: "ps-tiles is-small" }, () => quickActions().map((l) => tile(l))))))));
}

/* ------------------------------------------------------------------ sellers and stock keepers */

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
  const count = (n) => (data.loading ? "–" : String(n)); // not "0" while the numbers load
  const low = () => lowRows(data.rows).slice(0, 8).map(lowItem);
  const actions = () => {
    const links = quickActions();
    // the main job first: selling, or scanning for those who don't sell
    const first = links.findIndex((l) => l[0] === (can.sell ? "#/stock/sale" : "#/stock/scan"));
    const list = [links[first], ...links.filter((l, i) => i !== first && l[0] !== "#/stock/scan" && l[0] !== "#/stock/levels")];
    return t.div({ className: "ps-tiles", style: `--psQuickCols:${quickColumns(list.length)}` }, list.map((l, i) => tile(l, i === 0)));
  };
  return t.div({ className: "ps-stack" },
    t.header({ className: "ps-head ps-home-head" },
      t.div({ className: "ps-head-text" },
        t.h1({}, greeting),
        t.p({ className: "ps-head-sub ps-hub-line" }, () => (currentHub()
          ? [icon("ri-store-2-line"), t.span({}, currentHub().name)]
          : data.loading ? "" : tr("home.no_hub")))),
      () => (isPhone() ? meButton() : "")),
    installBanner(),
    actions,
    errorBox(() => data.error),
    () => data.error ? "" : t.div({ className: "ps-kpis" },
      () => kpi({ label: tr("home.units"), value: count(sum().units) }),
      () => kpi({ label: tr("home.variants"), value: count(sum().variants) }),
      () => kpi({ label: tr("home.low"), value: count(sum().low), note: tr("home.low_note_own", { n: LOW_STOCK }) }),
      () => kpi({ label: tr("home.out"), value: count(sum().zero), note: sum().zero && can.transfer ? t.a({ href: "#/stock/transfers", className: "ps-link" }, tr("home.ask_transfer")) : "" })),
    () => data.error ? "" : t.section({ className: "ps-section" },
      t.div({ className: "ps-label" }, t.span({}, () => tr("home.low_list")), seeStock()),
      () => (data.loading ? loadingRow() : low().length ? lowList(low()) : emptyState("ri-checkbox-circle-line", "home.all_good"))));
}

export function pageHome() {
  app.store.title = tr("app.name");
  return t.div(
    { className: "page ps-page" },
    t.div({ className: "page-content" }, () => (can.reports ? adminView() : staffView())),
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
        emptyState("ri-time-line", "soon.text"),
      ),
    );
  };
}
