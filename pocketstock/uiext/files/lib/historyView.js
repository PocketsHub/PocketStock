// Helpers shared by the stock-in / transfers / adjustments history lists.
import { tr, trn, getLang } from "./i18n.js";
import { variantLabel } from "./pickerlogic.js";
import { dayKey, countUnits } from "./viewlogic.js";
import { badge, emptyState, icon, itemName } from "./ui.js";

export function formatDate(created) {
  const d = new Date(String(created).replace(" ", "T"));
  if (isNaN(d)) return String(created || "");
  try {
    return d.toLocaleString(getLang() === "ar" ? "ar" : "en", { dateStyle: "medium", timeStyle: "short" });
  } catch (_) {
    return d.toLocaleString();
  }
}

// who made it: record.expand.by_staff, else "Administrator" for superusers
export function actorName(rec) {
  const s = rec.expand?.by_staff;
  if (s) return s.name || s.username || "";
  return rec.by_superuser ? tr("history.admin") : "";
}

// Fetches the line items of the given parent records. Returns {parentId: [{code, label, quantity}, ...]}.
export async function fetchItems(collection, parentField, parentIds) {
  const out = {};
  if (!parentIds.length) return out;
  const filter = parentIds.map((id) => `${parentField} = "${id}"`).join(" || ");
  const items = await app.pb.collection(collection).getFullList({ filter, expand: "variant.product", requestKey: null });
  for (const it of items) {
    const v = it.expand?.variant;
    (out[it[parentField]] ||= []).push({ code: v?.code || "", label: v ? variantLabel(v) : it.variant, quantity: it.quantity });
  }
  return out;
}

export async function loadHubs() {
  return app.pb.collection("hubs").getFullList({ sort: "name", requestKey: null });
}

// "2026-12-26" -> "Sat 26 Dec" (days are calendar days, so no time zone shift)
export function formatDay(day, opts = { weekday: "short", day: "numeric", month: "short" }) {
  const d = new Date(day + "T00:00:00Z");
  if (isNaN(d)) return String(day || "");
  return d.toLocaleDateString(getLang() === "ar" ? "ar" : "en-GB", { ...opts, timeZone: "UTC", numberingSystem: "latn" }).replace(",", "");
}

export function formatTime(created) {
  const d = new Date(String(created).replace(" ", "T"));
  return isNaN(d) ? "" : d.toLocaleTimeString(getLang() === "ar" ? "ar" : "en-GB", { hour: "2-digit", minute: "2-digit", numberingSystem: "latn" });
}

// "Today" / "Yesterday" / "Thu 24 Dec" for a dayKey()
export const dayTitle = (key) => (key === "today" || key === "yesterday" ? tr("common." + key) : formatDay(key));

// "Today, 11:42"
export function formatWhen(created) {
  const key = dayKey(created);
  return key ? dayTitle(key) + tr("common.comma") + " " + formatTime(created) : String(created || "");
}

// "66 units in 3 items"
export function unitsText(lines) {
  const { units, items } = countUnits(lines);
  return tr("common.units_in_items", { units: trn("common.units", units), items: trn("common.items", items) });
}

// One entry of a history list; its items open under it. rows: [{code, label, quantity}]
export function historyRow({ id, title, meta, note, pill, tone = "", rows = [] }) {
  const head = [
    t.span({ className: "ps-row-main" }, t.strong({}, title), t.span({ className: "ps-row-sub" }, [meta, note].filter(Boolean).join(" · "))),
    pill ? t.span({ dir: "ltr" }, badge(pill, tone)) : "",
  ];
  if (!rows.length) return t.li({ rid: id, className: "ps-row ps-hist-item" }, head);
  return t.li({ rid: id, className: "ps-hist-item" },
    t.details({}, t.summary({ className: "ps-row" }, head, icon("ri-arrow-down-s-line ps-row-more")),
      t.ul({ className: "ps-hist-lines" }, rows.map((r) => t.li({}, itemName(r.label), t.span({ className: "ps-num" }, "× " + r.quantity))))));
}

export const historyPanel = (rows) => t.section({ className: "ps-panel ps-history" },
  t.div({ className: "ps-panel-head" }, t.h2({}, () => tr("common.history"))),
  () => (rows().length ? t.ul({ className: "ps-rows" }, rows()) : emptyState("ri-history-line", "common.no_history")));

export const field = (label, ...children) => t.div({ className: "ps-fld" }, t.label({}, () => tr(label)), ...children);
// same, with an "Optional" tag after the label
export const optionalField = (label, ...children) =>
  t.div({ className: "ps-fld" }, t.label({}, () => tr(label), " ", t.span({ className: "ps-optional" }, () => tr("common.optional"))), ...children);

// A hub <select>. opts: [{id, name}] (static array or function returning one).
export function hubSelect({ value, options, onChange, disabled }) {
  return t.select(
    { value, disabled, onchange: (e) => onChange(e.target.value) },
    () => options().map((h) => t.option({ value: h.id, selected: () => value() === h.id }, h.name)),
  );
}
