import { errorText, tr, trn } from "../lib/i18n.js";
import { badge, emptyState, errorBox, icon, isPhone, itemName, loadingRow, notAllowed, pageHeader, thumb } from "../lib/ui.js";
import { openSheet } from "../lib/sheet.js";
import { post } from "../lib/api.js";
import { can } from "../lib/nav.js";
import { dayTitle, formatTime, formatWhen } from "../lib/historyView.js";
import { variantLabel } from "../lib/pickerlogic.js";
import { formatMoney } from "../lib/money.js";
import { countUnits, groupByDay } from "../lib/viewlogic.js";

const PER_PAGE = 30;

export function pageSales() {
  app.store.title = tr("app.name");
  const data = store({
    hubs: [], hub: "", items: [], page: 1, pages: 1, loading: false, error: "", currency: "",
    openId: "", details: {}, cancelId: "", reason: "", busy: false, cancelError: "", fileToken: "",
  });
  const money = (n) => formatMoney(n, data.currency);
  const plain = (n) => formatMoney(n);
  const hubName = (id) => data.hubs.find((h) => h.id === id)?.name || "";
  let seq = 0;

  async function load() {
    const my = ++seq;
    data.loading = true;
    data.error = "";
    try {
      const res = await app.pb.collection("sales").getList(data.page, PER_PAGE, {
        sort: "-created", expand: "seller", filter: data.hub ? `hub = "${data.hub}"` : "", requestKey: null,
      });
      if (my !== seq) return;
      data.items = res.items;
      data.pages = Math.max(1, res.totalPages);
      loadLines(res.items.map((s) => s.id));
    } catch (err) {
      if (!err.isAbort && my === seq) data.error = errorText(err);
    }
    if (my === seq) data.loading = false;
  }
  async function init() {
    load();
    try {
      data.hubs = await app.pb.collection("hubs").getFullList({ sort: "name", requestKey: null });
    } catch (_) { /* the hub names stay empty */ }
    try {
      data.currency = (await app.pb.collection("stock_settings").getFirstListItem("", { requestKey: null })).currency || "";
    } catch (_) { /* no currency suffix */ }
  }
  // the items of these sales, for the "4 items" counts and the detail panel
  async function loadLines(ids, showError = false) {
    if (!ids.length) return;
    try {
      const items = await app.pb.collection("sale_items").getFullList({ filter: ids.map((id) => `sale = "${id}"`).join(" || "), expand: "variant.product", requestKey: null });
      const map = Object.fromEntries(ids.map((id) => [id, []]));
      for (const it of items) map[it.sale]?.push(it);
      data.details = { ...data.details, ...map };
    } catch (err) {
      if (showError) data.error = errorText(err);
    }
  }
  // receipts are protected files: a short-lived file token is fetched each time a sale is opened
  async function refreshFileToken() {
    try {
      data.fileToken = await app.pb.files.getToken({ requestKey: null });
    } catch (_) {
      data.fileToken = "";
    }
  }
  async function cancelSale(s) {
    if (data.busy) return;
    data.cancelError = "";
    const reason = data.reason.trim();
    if (!reason) {
      data.cancelError = tr("sales.err_reason");
      return;
    }
    data.busy = true;
    try {
      await post(`/api/stock/sales/${s.id}/cancel`, { reason });
      app.toasts.success(tr("sales.cancelled"));
      data.cancelId = "";
      data.reason = "";
      await load();
    } catch (err) {
      data.cancelError = errorText(err);
    }
    data.busy = false;
  }

  const seller = (s) => s.expand?.seller?.name || s.expand?.seller?.username || (s.by_superuser ? tr("history.admin") : "");
  const client = (s) => (s.client_name ? t.strong({}, s.client_name) : t.span({ className: "ps-quiet" }, () => tr("sales.no_client")));
  const cancelled = (s) => s.status === "cancelled";
  const status = (s) => badge(() => tr("sales.status_" + s.status), cancelled(s) ? "danger" : "ok", { dot: !cancelled(s) });
  const units = (s) => (data.details[s.id] ? trn("common.items", countUnits(data.details[s.id]).units) : "");
  const cur = (s) => data.items.find((x) => x.id === s.id) || s; // rows are keyed by id, so look up the fresh record

  /* one sale, in a side panel (a bottom sheet on phones) */

  function open(s) {
    Object.assign(data, { openId: s.id, cancelId: "", reason: "", cancelError: "" });
    if (!data.details[s.id]) loadLines([s.id], true);
    if (s.receipt) refreshFileToken();
    openSheet({
      className: "ps-side",
      title: () => s.client_name || tr("sales.no_client"),
      desc: () => [formatWhen(s.created), s.client_phone].filter(Boolean).join(" · "),
      onClose: () => Object.assign(data, { openId: "", cancelId: "", reason: "", cancelError: "" }),
      body: () => [() => detail(cur(s))],
      foot: () => [() => footer(cur(s))],
    });
  }

  function detail(s) {
    const items = data.details[s.id];
    const dt = s.discount_type || "none";
    const discountText = dt === "percent" ? ` (${s.discount_value}%)` : "";
    return t.div(
      { className: "ps-stack ps-sale-detail" },
      t.div({ className: "ps-badges" }, status(s),
        () => (hubName(s.hub) ? badge(hubName(s.hub), "", { icon: "ri-store-2-line" }) : ""),
        seller(s) ? badge(() => tr("sales.sold_by", { name: seller(s) }), "", { icon: "ri-user-3-line" }) : ""),
      cancelled(s) ? t.p({ className: "ps-error" }, icon("ri-prohibited-line"), t.span({}, () => tr("sales.cancel_reason") + ": " + (s.cancel_reason || ""))) : "",
      !items ? loadingRow() : t.ul({ className: "ps-rows" }, items.map((it) => {
        const v = it.expand?.variant;
        return t.li({ className: "ps-row" },
          thumb({ product: v?.expand?.product }),
          t.span({ className: "ps-row-main" }, itemName(v ? variantLabel(v) : it.variant), t.span({ className: "ps-row-sub ps-num", dir: "ltr" }, `${it.quantity} × ${plain(it.unit_price)}`,
            it.list_price && it.list_price !== it.unit_price ? [" ", t.s({ title: tr("picker.list_price") }, plain(it.list_price))] : "")),
          t.strong({ className: "ps-num" }, plain(it.line_total)));
      })),
      t.div({ className: "ps-totals is-box" },
        t.div({}, t.span({}, () => tr("sale.subtotal")), t.span({ className: "ps-num" }, money(s.subtotal))),
        s.discount_amount ? t.div({}, t.span({}, () => tr("sale.discount") + discountText), t.span({ className: "ps-num", dir: "ltr" }, "−" + money(s.discount_amount))) : "",
        t.div({ className: "ps-total" }, t.span({}, () => tr("sale.total")), t.strong({ className: "ps-num" }, money(s.total))),
      ),
      () => {
        if (!s.receipt || !data.fileToken) return "";
        const url = app.pb.files.getURL(s, s.receipt, { token: data.fileToken });
        return t.div({ className: "ps-photo" },
          t.img({ className: "ps-photo-img", src: app.pb.files.getURL(s, s.receipt, { thumb: "200x200", token: data.fileToken }), alt: () => tr("sale.receipt") }),
          t.span({ className: "ps-row-main" }, t.strong({}, () => tr("sale.receipt")), t.span({ className: "ps-row-sub" }, () => tr("sales.receipt_note"))),
          t.a({ href: url, target: "_blank", rel: "noopener", className: "btn sm ps-line-btn" }, t.span({ className: "txt" }, () => tr("sales.open"))));
      },
      () => (data.cancelId === s.id
        ? t.div({ className: "ps-cancel" },
            t.strong({}, () => tr("sales.cancel_title")),
            t.p({}, () => tr("sales.cancel_note", { items: units(s), hub: hubName(s.hub) })),
            t.div({ className: "ps-fld" },
              t.label({ htmlFor: "ps-cancel-reason" }, () => tr("sales.cancel_reason")),
              t.input({ id: "ps-cancel-reason", type: "text", onmount: (el) => el.focus(), value: () => data.reason, oninput: (e) => (data.reason = e.target.value), onkeydown: (e) => { if (e.key === "Enter") cancelSale(s); } })),
            errorBox(() => data.cancelError))
        : ""),
    );
  }

  function footer(s) {
    if (!can.cancelSale || cancelled(s)) return "";
    if (data.cancelId !== s.id) {
      return t.button({ type: "button", className: "btn danger ps-grow", onclick: () => Object.assign(data, { cancelId: s.id, reason: "", cancelError: "" }) },
        icon("ri-prohibited-line"), t.span({ className: "txt" }, () => tr("sales.cancel")));
    }
    return [
      t.button({ type: "button", className: "btn ps-line-btn", onclick: () => Object.assign(data, { cancelId: "", cancelError: "" }) }, t.span({ className: "txt" }, () => tr("sales.keep"))),
      t.button({ type: "button", className: () => "btn danger is-strong" + (data.busy ? " loading" : ""), disabled: () => data.busy || !data.reason.trim(), onclick: () => cancelSale(s) }, t.span({ className: "txt" }, () => tr("sales.confirm_cancel"))),
    ];
  }

  /* the list */

  const amount = (s) => (cancelled(cur(s)) ? t.s({ className: "ps-num ps-quiet" }, plain(s.total)) : t.strong({ className: "ps-num" }, plain(s.total)));

  const phoneList = () => groupByDay(data.items).map((g) => t.section({ rid: g.key, className: "ps-section" },
    t.div({ className: "ps-label" }, () => dayTitle(g.key)),
    t.ul({ className: "ps-rows is-card" }, g.items.map((s) => t.li({ rid: s.id },
      t.button({ type: "button", className: "ps-row", onclick: () => open(s) },
        t.span({ className: "ps-row-main" }, client(s), t.span({ className: "ps-row-sub" }, () => [formatTime(s.created), units(s), seller(s)].filter(Boolean).join(" · "))),
        t.span({ className: "ps-row-end" }, () => amount(s), () => (cancelled(cur(s)) ? status(cur(s)) : ""))))))));

  const table = () => t.div({ className: "ps-table-wrap is-framed" }, t.table({ className: "ps-table is-clickable" },
    t.thead({}, t.tr({},
      ["sale.section_client", "sales.when", "stock.hub", "reports.seller", "sale.section_items", "hubs.status"].map((k) => t.th({}, () => tr(k))),
      t.th({ className: "ps-num" }, () => tr("sale.total")))),
    t.tbody({}, data.items.map((s) => t.tr({ rid: s.id, className: () => (data.openId === s.id ? "is-open" : ""), onclick: () => open(s) },
      t.td({ className: "ps-cell-title" }, t.button({ type: "button", className: "ps-cell-btn", onclick: (e) => { e.stopPropagation(); open(s); } }, client(s))),
      t.td({}, () => formatWhen(s.created)),
      t.td({}, () => hubName(s.hub)),
      t.td({}, () => seller(s)),
      t.td({}, () => units(s)),
      t.td({}, () => status(cur(s))),
      t.td({ className: "ps-num" }, () => amount(s)))))));

  function list() {
    if (data.items.length) return isPhone() ? phoneList() : table();
    return data.loading ? loadingRow() : emptyState("ri-file-list-3-line", "sales.empty");
  }

  const pager = () => (data.pages > 1
    ? t.div({ className: "ps-pager" },
        t.button({ type: "button", className: "btn sm ps-line-btn", disabled: () => data.page <= 1, onclick: () => { data.page--; load(); } }, t.span({ className: "txt" }, () => tr("sales.prev"))),
        t.span({ className: "ps-quiet ps-num" }, () => `${data.page} / ${data.pages}`),
        t.button({ type: "button", className: "btn sm ps-line-btn", disabled: () => data.page >= data.pages, onclick: () => { data.page++; load(); } }, t.span({ className: "txt" }, () => tr("sales.next"))))
    : "");

  // sellers see their hub's sales and admins all of them; stock keepers have no access
  const allowed = () => can.sell || can.cancelSale;
  if (allowed()) init();
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader("nav.sales", () => (can.sell
        ? t.a({ href: "#/stock/sale", className: "btn", title: () => tr("nav.sale") }, icon("ri-add-line"), t.span({ className: "txt" }, () => tr("nav.sale")))
        : "")),
      () => (allowed()
        ? t.div({ className: "ps-stack" },
            () => (can.manageAdmin
              ? t.div({ className: "ps-toolbar" },
                  t.select({ className: "ps-hubfilter", "aria-label": () => tr("stock.hub"), onchange: (e) => { data.hub = e.target.value; data.page = 1; load(); } },
                    t.option({ value: "" }, () => tr("stock.all_hubs")),
                    () => data.hubs.map((h) => t.option({ value: h.id, selected: () => data.hub === h.id }, h.name))))
              : ""),
            errorBox(() => data.error),
            () => list(),
            pager)
        : notAllowed()),
    ),
  );
}
