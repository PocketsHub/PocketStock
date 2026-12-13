import { tr, errorText } from "../lib/i18n.js";
import { pageHeader, emptyState } from "../lib/ui.js";
import { post } from "../lib/api.js";
import { can } from "../lib/nav.js";
import { formatDate } from "../lib/historyView.js";
import { variantLabel } from "../lib/pickerlogic.js";
import { formatMoney } from "../lib/money.js";

const PER_PAGE = 30;

export function pageSales() {
  app.store.title = tr("app.name");
  const data = store({
    hubs: [], hub: "", items: [], page: 1, pages: 1, loading: false, error: "", currency: "",
    openId: "", details: {}, cancelId: "", reason: "", busy: false, cancelError: "", fileToken: "",
  });
  const money = (n) => formatMoney(n, data.currency);
  const hubName = (id) => data.hubs.find((h) => h.id === id)?.name || id;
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
    } catch (err) {
      if (!err.isAbort && my === seq) data.error = errorText(err);
    }
    if (my === seq) data.loading = false;
  }
  async function init() {
    try {
      data.hubs = await app.pb.collection("hubs").getFullList({ sort: "name", requestKey: null });
    } catch (_) { /* names fall back to ids */ }
    try {
      data.currency = (await app.pb.collection("stock_settings").getFirstListItem("", { requestKey: null })).currency || "";
    } catch (_) { /* no currency suffix */ }
    load();
  }
  async function loadDetail(id) {
    try {
      const items = await app.pb.collection("sale_items").getFullList({ filter: `sale = "${id}"`, expand: "variant.product", requestKey: null });
      data.details = { ...data.details, [id]: items };
    } catch (err) {
      data.error = errorText(err);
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
  function toggle(id) {
    data.openId = data.openId === id ? "" : id;
    data.cancelId = "";
    data.reason = "";
    data.cancelError = "";
    if (data.openId && !data.details[id]) loadDetail(id);
    if (data.openId) refreshFileToken();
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
  const status = (s) => t.span({ className: "label " + (s.status === "cancelled" ? "danger" : "success") }, () => tr("sales.status_" + s.status));

  function detail(s) {
    const items = data.details[s.id];
    const dt = s.discount_type || "none";
    const discountText = dt === "none" ? tr("sale.discount_none") : dt === "percent" ? s.discount_value + "%" : money(s.discount_value);
    return t.div(
      { className: "ps-sale-detail" },
      () => (s.client_name || s.client_phone ? t.div({ className: "txt-hint" }, [s.client_name, s.client_phone].filter(Boolean).join(" · ")) : ""),
      !items ? t.p({ className: "txt-hint" }, () => tr("common.loading")) : t.ul({ className: "ps-hist-lines" }, items.map((it) => {
        const v = it.expand?.variant;
        return t.li({}, `${v ? v.code + " " + variantLabel(v) : it.variant} × ${it.quantity} @ ${money(it.unit_price)} = ${money(it.line_total)}`);
      })),
      t.div({ className: "ps-totals" },
        t.div({}, t.span({}, () => tr("sale.subtotal")), t.span({ className: "ps-num" }, money(s.subtotal))),
        t.div({}, t.span({}, () => tr("sale.discount") + " (" + discountText + ")"), t.span({ className: "ps-num" }, "-" + money(s.discount_amount))),
        t.div({ className: "ps-total" }, t.strong({}, () => tr("sale.total")), t.strong({ className: "ps-num" }, money(s.total))),
      ),
      () =>
        s.receipt && data.fileToken
          ? t.a(
              { href: app.pb.files.getURL(s, s.receipt, { token: data.fileToken }), target: "_blank", rel: "noopener" },
              t.img({ className: "ps-receipt-preview", src: app.pb.files.getURL(s, s.receipt, { thumb: "200x200", token: data.fileToken }), alt: () => tr("sale.receipt") }),
            )
          : "",
      s.status === "cancelled" ? t.div({ className: "alert danger" }, () => tr("sales.cancel_reason") + ": " + (s.cancel_reason || "")) : "",
      () =>
        can.cancelSale && s.status !== "cancelled"
          ? data.cancelId === s.id
            ? t.div(
                { className: "ps-cancel" },
                t.input({ type: "text", "aria-label": () => tr("sales.cancel_reason"), placeholder: () => tr("sales.cancel_reason"), value: () => data.reason, oninput: (e) => (data.reason = e.target.value) }),
                () => (data.cancelError ? t.div({ className: "alert danger ps-error", role: "alert" }, data.cancelError) : ""),
                t.div({ className: "ps-actions" },
                  t.button({ type: "button", className: "btn transparent", onclick: () => { data.cancelId = ""; data.cancelError = ""; } }, () => tr("common.cancel")),
                  t.button({ type: "button", className: () => "btn danger" + (data.busy ? " loading" : ""), disabled: () => data.busy || !data.reason.trim(), onclick: () => cancelSale(s) }, () => tr("sales.confirm_cancel")),
                ),
              )
            : t.div({ className: "ps-actions" }, t.button({ type: "button", className: "btn danger sm", onclick: () => { data.cancelId = s.id; data.reason = ""; data.cancelError = ""; } }, () => tr("sales.cancel")))
          : "",
    );
  }

  const cur = (s) => data.items.find((x) => x.id === s.id) || s; // rows are keyed by id, so look up the fresh record
  const row = (s) =>
    t.div(
      { rid: s.id, className: "ps-hist-item" },
      t.button(
        { type: "button", className: "ps-sale-head", "aria-expanded": () => String(data.openId === s.id), onclick: () => toggle(s.id) },
        t.span({ className: "ps-sale-main" }, t.strong({}, () => s.client_name || tr("sales.no_client")), " ", () => status(cur(s))),
        t.span({ className: "ps-num ps-sale-total" }, money(s.total)),
        t.small({ className: "txt-hint ps-sale-meta" }, () => `${formatDate(s.created)} · ${hubName(s.hub)} · ${seller(s)}`),
      ),
      () => (data.openId === s.id ? detail(cur(s)) : ""),
    );

  // sellers see their hub's sales and admins all of them; stock keepers have no access
  const allowed = () => can.sell || can.cancelSale;
  if (allowed()) init();
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader("nav.sales"),
      () => (allowed() ? list() : t.p({ className: "txt-hint" }, () => tr("common.not_allowed"))),
    ),
  );

  function list() {
    return t.div(
      {},
      () =>
        can.manageAdmin
          ? t.div({ className: "ps-toolbar" },
              t.select({ className: "ps-hubfilter", "aria-label": () => tr("stock.hub"), onchange: (e) => { data.hub = e.target.value; data.page = 1; data.openId = ""; load(); } },
                t.option({ value: "" }, () => tr("stock.all_hubs")),
                () => data.hubs.map((h) => t.option({ value: h.id, selected: () => data.hub === h.id }, h.name))))
          : "",
      () => (data.error ? t.div({ className: "alert danger ps-error", role: "alert" }, data.error) : ""),
      () => (!data.loading && !data.items.length ? emptyState("ri-file-list-3-line", "sales.empty") : ""),
      () => (data.items.length ? t.div({ className: "ps-history ps-sales" }, () => data.items.map(row)) : ""),
      () =>
        data.pages > 1
          ? t.div({ className: "ps-actions" },
              t.button({ type: "button", className: "btn sm transparent", disabled: () => data.page <= 1, onclick: () => { data.page--; load(); } }, () => tr("sales.prev")),
              t.span({ className: "txt-hint" }, () => `${data.page} / ${data.pages}`),
              t.button({ type: "button", className: "btn sm transparent", disabled: () => data.page >= data.pages, onclick: () => { data.page++; load(); } }, () => tr("sales.next")))
          : "",
    );
  }
}
