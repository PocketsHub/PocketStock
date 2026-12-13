import { tr, errorText } from "../lib/i18n.js";
import { pageHeader, emptyState } from "../lib/ui.js";
import { post } from "../lib/api.js";
import { can } from "../lib/nav.js";
import { linePicker } from "../lib/linePicker.js";
import { fetchItems, formatDate, actorName, optionalField, loadHubs } from "../lib/historyView.js";

export function pageStockIn() {
  app.store.title = tr("app.name");
  const data = store({ lines: [], note: "", saving: false, error: "", history: [], items: {}, hubName: "" });

  const picker = linePicker({ hubId: "", onChange: (l) => (data.lines = l) });

  async function loadHistory() {
    try {
      const recs = await app.pb.collection("stock_ins").getList(1, 20, { sort: "-created", expand: "hub,by_staff", requestKey: null });
      data.items = await fetchItems("stock_in_items", "stock_in", recs.items.map((r) => r.id));
      data.history = recs.items;
    } catch (err) {
      if (!err.isAbort) data.error = errorText(err);
    }
  }
  async function init() {
    try {
      const main = (await loadHubs()).find((h) => h.type === "main");
      if (main) {
        data.hubName = main.name;
        picker.setHub(main.id);
      }
    } catch (_) { /* shown by history error */ }
    loadHistory();
  }

  async function submit() {
    data.error = "";
    if (!data.lines.length) {
      data.error = tr("picker.err_lines");
      return;
    }
    data.saving = true;
    try {
      await post("/api/stock/in", { lines: data.lines, note: data.note.trim() });
      app.toasts.success(tr("stockin.saved"));
      data.note = "";
      picker.reset();
      loadHistory();
    } catch (err) {
      data.error = errorText(err);
    }
    data.saving = false;
  }

  function form() {
    return t.form(
      { className: "ps-form", onsubmit: (e) => { e.preventDefault(); submit(); } },
      () => (data.hubName ? t.p({ className: "txt-hint" }, () => tr("stockin.into", { hub: data.hubName })) : ""),
      picker,
      optionalField("common.note", t.input({ type: "text", value: () => data.note, oninput: (e) => (data.note = e.target.value) })),
      () => (data.error ? t.div({ className: "alert danger ps-error", role: "alert" }, data.error) : ""),
      t.div(
        { className: "ps-actions" },
        t.button({ type: "submit", className: () => "btn expanded-sm" + (data.saving ? " loading" : ""), disabled: () => data.saving || !data.lines.length }, t.i({ className: "ri-inbox-archive-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("stockin.submit"))),
      ),
    );
  }

  function historyView() {
    return t.div(
      { className: "ps-history" },
      t.h6({}, () => tr("common.history")),
      () => (data.history.length ? "" : emptyState("ri-history-line", "common.no_history")),
      () =>
        data.history.map((r) =>
          t.div(
            { rid: r.id, className: "ps-hist-item" },
            t.div({ className: "ps-hist-head" }, t.strong({}, formatDate(r.created)), t.span({ className: "txt-hint" }, " · " + actorName(r))),
            r.note ? t.div({ className: "txt-hint" }, r.note) : "",
            t.ul({ className: "ps-hist-lines" }, (data.items[r.id] || []).map((s) => t.li({}, s))),
          ),
        ),
    );
  }

  init();
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader("nav.stockin"),
      () => (can.stockIn ? t.div({}, form(), historyView()) : t.p({ className: "txt-hint" }, () => tr("common.not_allowed"))),
    ),
  );
}
