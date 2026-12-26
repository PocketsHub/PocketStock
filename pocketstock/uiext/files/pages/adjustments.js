import { errorText, tr } from "../lib/i18n.js";
import { errorBox, icon, itemName, notAllowed, pageHeader, panel, thumb } from "../lib/ui.js";
import { post } from "../lib/api.js";
import { can } from "../lib/nav.js";
import { variantSearch } from "../lib/linePicker.js";
import { variantLabel, parseChange, stockMap, available } from "../lib/pickerlogic.js";
import { formatWhen, actorName, field, loadHubs, historyPanel, historyRow } from "../lib/historyView.js";

export function pageAdjustments() {
  app.store.title = tr("app.name");
  const data = store({ hubs: [], hub: "", variant: null, change: "", reason: "", stock: null, saving: false, error: "", history: [] });

  const active = () => data.hubs.filter((h) => h.active);
  const hubName = (id) => data.hubs.find((h) => h.id === id)?.name || id;

  async function loadStock() {
    if (!data.hub) return;
    const hub = data.hub;
    try {
      const map = stockMap(await app.pb.collection("stock").getFullList({ filter: `hub = "${hub}"`, requestKey: null }));
      if (hub === data.hub) data.stock = map;
    } catch (_) {
      if (hub === data.hub) data.stock = null; // unknown, not 0
    }
  }
  async function loadHistory() {
    try {
      data.history = (await app.pb.collection("adjustments").getList(1, 20, { sort: "-created", expand: "variant.product,by_staff", requestKey: null })).items;
    } catch (err) {
      if (!err.isAbort) data.error = errorText(err);
    }
  }
  async function init() {
    try {
      data.hubs = await loadHubs();
      data.hub = active()[0]?.id || "";
      loadStock();
    } catch (err) {
      data.error = errorText(err);
    }
    loadHistory();
  }

  async function submit() {
    data.error = "";
    const change = parseChange(data.change);
    if (!data.hub || !data.variant) {
      data.error = tr("adjustments.err_variant");
      return;
    }
    if (!change) {
      data.error = tr("adjustments.err_change");
      return;
    }
    if (!data.reason.trim()) {
      data.error = tr("adjustments.err_reason");
      return;
    }
    data.saving = true;
    try {
      await post("/api/stock/adjustments", { hub: data.hub, variant: data.variant.id, change, reason: data.reason.trim() });
      app.toasts.success(tr("adjustments.saved"));
      Object.assign(data, { variant: null, change: "", reason: "" });
      loadStock();
      loadHistory();
    } catch (err) {
      data.error = errorText(err);
    }
    data.saving = false;
  }

  const search = variantSearch({ onPick: (v) => (data.variant = v) });
  const now = () => (data.stock ? available(data.stock, data.variant?.id) : "–");
  const after = () => (data.stock ? now() + parseChange(data.change) : "–");

  function form() {
    return t.form(
      { className: "ps-form", onsubmit: (e) => { e.preventDefault(); submit(); } },
      panel(() => tr("adjustments.new"), {},
        field(
          "stock.hub",
          t.select(
            { "aria-label": () => tr("stock.hub"), value: () => data.hub, onchange: (e) => { data.hub = e.target.value; data.stock = null; loadStock(); } },
            () => active().map((h) => t.option({ value: h.id, selected: () => data.hub === h.id }, h.name)),
          ),
        ),
        field(
          "common.item",
          () =>
            data.variant
              ? t.div(
                  { className: "ps-picked" },
                  thumb({ product: data.variant.expand?.product }),
                  t.span({ className: "ps-row-main" }, itemName(variantLabel(data.variant)), t.span({ className: "ps-code" }, data.variant.code)),
                  t.span({ className: "ps-picked-count" }, () => tr("adjustments.at_hub", { n: now(), hub: hubName(data.hub) })),
                  t.button({ type: "button", className: "ps-round is-plain", title: () => tr("picker.remove"), "aria-label": () => tr("picker.remove"), onclick: () => (data.variant = null) }, icon("ri-close-line")),
                )
              : search,
        ),
        t.div({ className: "ps-row2" },
          field("adjustments.change", t.input({ type: "text", inputMode: "text", dir: "ltr", placeholder: "+5 / -3", "aria-label": () => tr("adjustments.change"), value: () => data.change, oninput: (e) => (data.change = e.target.value) })),
          field("adjustments.reason", t.input({ type: "text", required: true, placeholder: () => tr("adjustments.reason_hint"), "aria-label": () => tr("adjustments.reason"), value: () => data.reason, oninput: (e) => (data.reason = e.target.value) }))),
        () => (data.variant && parseChange(data.change)
          ? t.div({ className: () => "ps-after" + (after() < 0 ? " is-bad" : "") }, t.span({}, () => tr("adjustments.after")),
              t.span({ className: "ps-num", dir: "ltr" }, () => String(now()), icon("ri-arrow-right-line"), t.strong({}, () => String(after()))))
          : ""),
        errorBox(() => data.error)),
      t.div({ className: "ps-actions" }, t.button({ type: "submit", className: () => "btn" + (data.saving ? " loading" : ""), disabled: () => data.saving }, icon("ri-check-line"), t.span({ className: "txt" }, () => tr("adjustments.submit")))),
    );
  }

  const history = () => historyPanel(() => data.history.map((r) => {
    const v = r.expand?.variant;
    return historyRow({
      id: r.id, title: v ? variantLabel(v) : r.variant, meta: [formatWhen(r.created), hubName(r.hub), actorName(r)].filter(Boolean).join(" · "), note: r.reason,
      pill: (r.change > 0 ? "+" : "−") + Math.abs(r.change), tone: r.change > 0 ? "ok" : "danger",
    });
  }));

  init();
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader("nav.adjustments"),
      () => (can.adjust ? t.div({ className: "ps-cols" }, form(), history()) : notAllowed()),
    ),
  );
}
