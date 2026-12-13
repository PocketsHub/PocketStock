import { tr, errorText, getLang } from "../lib/i18n.js";
import { pageHeader, emptyState } from "../lib/ui.js";
import { post } from "../lib/api.js";
import { can, currentHub } from "../lib/nav.js";
import { linePicker } from "../lib/linePicker.js";
import { fetchItems, formatDate, actorName, field, optionalField, loadHubs } from "../lib/historyView.js";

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
      const first = isAdmin() ? own || active()[0]?.id : own;
      if (first) setFrom(first);
    } catch (err) {
      data.error = errorText(err);
    }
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
    field(label, t.select({ value, disabled, onchange: (e) => onChange(e.target.value) }, () => options().map((h) => t.option({ value: h.id, selected: () => value() === h.id }, h.name))));

  function form() {
    return t.form(
      { className: "ps-form", onsubmit: (e) => { e.preventDefault(); submit(); } },
      select("transfers.from", () => data.from, fromOptions, setFrom, () => !isAdmin()),
      select("transfers.to", () => data.to, toOptions, (id) => (data.to = id)),
      picker,
      optionalField("common.note", t.input({ type: "text", value: () => data.note, oninput: (e) => (data.note = e.target.value) })),
      () => (data.error ? t.div({ className: "alert danger ps-error", role: "alert" }, data.error) : ""),
      t.div(
        { className: "ps-actions" },
        t.button({ type: "submit", className: () => "btn expanded-sm" + (data.saving ? " loading" : ""), disabled: () => data.saving || !data.lines.length || !data.from || !data.to }, t.i({ className: "ri-truck-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("transfers.submit"))),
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
            t.div({ className: "ps-hist-head" }, t.strong({}, t.bdi({}, hubName(r.from_hub)), getLang() === "ar" ? " ← " : " → ", t.bdi({}, hubName(r.to_hub))), t.span({ className: "txt-hint" }, " · " + formatDate(r.created) + " · " + actorName(r))),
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
      pageHeader("nav.transfers"),
      () => (can.transfer ? t.div({}, form(), historyView()) : t.p({ className: "txt-hint" }, () => tr("common.not_allowed"))),
    ),
  );
}
