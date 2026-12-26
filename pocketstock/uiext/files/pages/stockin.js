import { errorText, tr, trn } from "../lib/i18n.js";
import { badge, errorBox, icon, isPhone, notAllowed, pageHeader, panel } from "../lib/ui.js";
import { post } from "../lib/api.js";
import { can } from "../lib/nav.js";
import { linePicker } from "../lib/linePicker.js";
import { fetchItems, formatWhen, actorName, optionalField, loadHubs, historyPanel, historyRow, unitsText } from "../lib/historyView.js";
import { countUnits } from "../lib/viewlogic.js";

export function pageStockIn() {
  app.store.title = tr("app.name");
  const data = store({ lines: [], note: "", saving: false, error: "", history: [], items: {}, hubName: "" });

  const picker = linePicker({ hubId: "", stockKey: "picker.in_stock", onChange: (l) => (data.lines = l) });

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

  const units = () => countUnits(data.lines).units;

  function form() {
    return t.form(
      { className: "ps-form", onsubmit: (e) => { e.preventDefault(); submit(); } },
      panel(() => tr("stockin.items"), { aside: () => (data.hubName && !isPhone() ? badge(() => tr("stockin.into", { hub: data.hubName }), "lime", { icon: "ri-store-2-line" }) : "") },
        picker,
        optionalField("common.note", t.textarea({ rows: 2, placeholder: () => tr("stockin.note_hint"), value: () => data.note, oninput: (e) => (data.note = e.target.value) })),
        errorBox(() => data.error)),
      t.div(
        { className: "ps-actions" },
        () => (data.lines.length ? t.span({ className: "ps-sum" }, unitsText(data.lines)) : ""),
        t.button({ type: "submit", className: () => "btn" + (data.saving ? " loading" : ""), disabled: () => data.saving || !data.lines.length }, icon("ri-check-line"),
          t.span({ className: "txt" }, () => (isPhone() && units() ? trn("stockin.submit_n", units()) : tr("stockin.submit")))),
      ),
    );
  }

  const history = () => historyPanel(() => data.history.map((r) => {
    const lines = data.items[r.id] || [];
    const n = countUnits(lines).units;
    return historyRow({
      id: r.id, title: trn("common.units", n) + tr("common.comma") + " " + trn("common.items", lines.length),
      meta: formatWhen(r.created) + " · " + actorName(r), note: r.note, pill: "+" + n, tone: "ok", rows: lines,
    });
  }));

  init();
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader("nav.stockin", { sub: () => (isPhone() && data.hubName ? tr("stockin.receiving", { hub: data.hubName }) : "") }),
      () => (can.stockIn ? t.div({ className: "ps-cols" }, form(), history()) : notAllowed()),
    ),
  );
}
