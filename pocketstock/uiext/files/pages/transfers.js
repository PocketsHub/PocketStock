import { errorText, getLang, tr, trn } from "../lib/i18n.js";
import { errorBox, icon, notAllowed, pageHeader, panel } from "../lib/ui.js";
import { post } from "../lib/api.js";
import { can, currentHub } from "../lib/nav.js";
import { linePicker } from "../lib/linePicker.js";
import { fetchItems, formatWhen, actorName, field, optionalField, loadHubs, historyPanel, historyRow, unitsText } from "../lib/historyView.js";
import { countUnits } from "../lib/viewlogic.js";
import { takeHandOff } from "../lib/handoff.js";

export function pageTransfers() {
  app.store.title = tr("app.name");
  const data = store({ hubs: [], from: "", to: "", lines: [], note: "", saving: false, error: "", history: [], items: {} });

  const picker = linePicker({ hubId: "", onChange: (l) => (data.lines = l) });

  const isAdmin = () => can.manageAdmin;
  const active = () => data.hubs.filter((h) => h.active);
  const fromOptions = () => (isAdmin() ? active() : active().filter((h) => h.id === currentHub()?.id));
  const toOptions = () => active().filter((h) => h.id !== data.from);
  const hubName = (id) => data.hubs.find((h) => h.id === id)?.name || id;

  function setFrom(id) {
    data.from = id;
    if (data.to === id || !toOptions().some((h) => h.id === data.to)) data.to = toOptions()[0]?.id || "";
    picker.setHub(id);
  }

  async function loadHistory() {
    try {
      const recs = await app.pb.collection("transfers").getList(1, 20, { sort: "-created", expand: "by_staff", requestKey: null });
      data.items = await fetchItems("transfer_items", "transfer", recs.items.map((r) => r.id));
      data.history = recs.items;
    } catch (err) {
      if (!err.isAbort) data.error = errorText(err);
    }
  }
  async function init() {
    try {
      data.hubs = await loadHubs();
      const own = currentHub()?.id;
      // stock usually leaves the main hub, so administrators start there
      const first = isAdmin() ? own || active().find((h) => h.type === "main")?.id || active()[0]?.id : own;
      if (first) setFrom(first);
    } catch (err) {
      data.error = errorText(err);
    }
    const scanned = takeHandOff("transfer"); // "Transfer" on the scan page
    if (scanned) picker.add(scanned);
    loadHistory();
  }

  async function submit() {
    data.error = "";
    if (!data.from || !data.to) {
      data.error = tr("transfers.err_hubs");
      return;
    }
    if (!data.lines.length) {
      data.error = tr("picker.err_lines");
      return;
    }
    data.saving = true;
    try {
      await post("/api/stock/transfers", { from_hub: data.from, to_hub: data.to, lines: data.lines, note: data.note.trim() });
      app.toasts.success(tr("transfers.saved"));
      data.note = "";
      picker.reset();
      loadHistory();
    } catch (err) {
      data.error = errorText(err);
    }
    data.saving = false;
  }

  const select = (label, value, options, onChange, disabled) =>
    field(label, t.select({ "aria-label": () => tr(label), value, disabled: disabled || false, onchange: (e) => onChange(e.target.value) }, () => options().map((h) => t.option({ value: h.id, selected: () => value() === h.id }, h.name))));

  function form() {
    return t.form(
      { className: "ps-form", onsubmit: (e) => { e.preventDefault(); submit(); } },
      panel(() => tr("transfers.new"), {},
        t.div({ className: "ps-route" },
          select("transfers.from", () => data.from, fromOptions, setFrom, () => !isAdmin()),
          t.span({ className: "ps-route-arrow", ariaHidden: true }, icon("ri-arrow-right-line")),
          select("transfers.to", () => data.to, toOptions, (id) => (data.to = id))),
        picker,
        optionalField("common.note", t.input({ type: "text", value: () => data.note, oninput: (e) => (data.note = e.target.value) })),
        errorBox(() => data.error)),
      t.div(
        { className: "ps-actions" },
        () => (data.lines.length ? t.span({ className: "ps-sum" }, unitsText(data.lines)) : ""),
        t.button({ type: "submit", className: () => "btn" + (data.saving ? " loading" : ""), disabled: () => data.saving || !data.lines.length || !data.from || !data.to }, icon("ri-truck-line"),
          t.span({ className: "txt" }, () => (data.lines.length && data.to ? trn("transfers.submit_n", countUnits(data.lines).units, { hub: hubName(data.to) }) : tr("transfers.submit")))),
      ),
    );
  }

  const history = () => historyPanel(() => data.history.map((r) => {
    const lines = data.items[r.id] || [];
    return historyRow({
      id: r.id, title: [t.bdi({}, hubName(r.from_hub)), getLang() === "ar" ? " ← " : " → ", t.bdi({}, hubName(r.to_hub))],
      meta: formatWhen(r.created) + " · " + actorName(r), note: r.note, pill: String(countUnits(lines).units), rows: lines,
    });
  }));

  init();
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader("nav.transfers"),
      () => (can.transfer ? t.div({ className: "ps-cols" }, form(), history()) : notAllowed()),
    ),
  );
}
