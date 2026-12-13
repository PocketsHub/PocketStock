import { tr, errorText } from "../lib/i18n.js";
import { pageHeader, emptyState } from "../lib/ui.js";
import { post } from "../lib/api.js";
import { can } from "../lib/nav.js";
import { variantSearch } from "../lib/linePicker.js";
import { variantLabel, parseChange, stockMap, available } from "../lib/pickerlogic.js";
import { formatDate, actorName, field, loadHubs } from "../lib/historyView.js";

export function pageAdjustments() {
  app.store.title = tr("app.name");
  const data = store({ hubs: [], hub: "", variant: null, change: "", reason: "", stock: {}, saving: false, error: "", history: [] });

  const active = () => data.hubs.filter((h) => h.active);

  async function loadStock() {
    if (!data.hub) return;
    try {
      data.stock = stockMap(await app.pb.collection("stock").getFullList({ filter: `hub = "${data.hub}"`, requestKey: null }));
    } catch (_) {
      data.stock = {};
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

  function form() {
    return t.form(
      { className: "ps-form", onsubmit: (e) => { e.preventDefault(); submit(); } },
      field(
        "stock.hub",
        t.select(
          { value: () => data.hub, onchange: (e) => { data.hub = e.target.value; loadStock(); } },
          () => active().map((h) => t.option({ value: h.id, selected: () => data.hub === h.id }, h.name)),
        ),
      ),
      field(
        "adjustments.variant",
        () =>
          data.variant
            ? t.div(
                { className: "ps-line" },
                t.div(
                  { className: "ps-line-main" },
                  t.span({ className: "ps-code txt-code" }, data.variant.code),
                  t.span({ className: "ps-line-label" }, variantLabel(data.variant)),
                  t.small({ className: "txt-hint" }, () => tr("picker.available", { n: available(data.stock, data.variant.id) })),
                ),
                t.button({ type: "button", className: "btn sm transparent circle", title: () => tr("picker.remove"), onclick: () => (data.variant = null) }, t.i({ className: "ri-close-line" })),
              )
            : search,
      ),
      field("adjustments.change", t.input({ type: "text", inputMode: "numeric", dir: "ltr", placeholder: "+5 / -3", value: () => data.change, oninput: (e) => (data.change = e.target.value) })),
      field("adjustments.reason", t.input({ type: "text", required: true, value: () => data.reason, oninput: (e) => (data.reason = e.target.value) })),
      () => (data.error ? t.div({ className: "alert danger ps-error", role: "alert" }, data.error) : ""),
      t.div({ className: "ps-actions" }, t.button({ type: "submit", className: () => "btn expanded-sm" + (data.saving ? " loading" : ""), disabled: () => data.saving }, t.i({ className: "ri-check-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("adjustments.submit")))),
    );
  }

  function historyView() {
    const hubName = (id) => data.hubs.find((h) => h.id === id)?.name || id;
    return t.div(
      { className: "ps-history" },
      t.h6({}, () => tr("common.history")),
      () => (data.history.length ? "" : emptyState("ri-history-line", "common.no_history")),
      () =>
        data.history.map((r) => {
          const v = r.expand?.variant;
          return t.div(
            { rid: r.id, className: "ps-hist-item" },
            t.div({ className: "ps-hist-head" }, t.strong({ dir: "ltr" }, (r.change > 0 ? "+" : "") + r.change), " " + (v ? v.code + " " + variantLabel(v) : r.variant)),
            t.div({ className: "txt-hint" }, hubName(r.hub) + " · " + formatDate(r.created) + " · " + actorName(r)),
            t.div({}, r.reason),
          );
        }),
    );
  }

  init();
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader("nav.adjustments"),
      () => (can.adjust ? t.div({}, form(), historyView()) : t.p({ className: "txt-hint" }, () => tr("common.not_allowed"))),
    ),
  );
}
