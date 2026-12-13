// Helpers shared by the stock-in / transfers / adjustments history lists.
import { tr, getLang } from "./i18n.js";
import { variantLabel } from "./pickerlogic.js";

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

// Fetches the line items of the given parent records. Returns {parentId: ["Label x 3", ...]}.
export async function fetchItems(collection, parentField, parentIds) {
  const out = {};
  if (!parentIds.length) return out;
  const filter = parentIds.map((id) => `${parentField} = "${id}"`).join(" || ");
  const items = await app.pb.collection(collection).getFullList({ filter, expand: "variant.product", requestKey: null });
  for (const it of items) {
    const v = it.expand?.variant;
    (out[it[parentField]] ||= []).push((v ? v.code + " " + variantLabel(v) : it.variant) + " × " + it.quantity);
  }
  return out;
}

export async function loadHubs() {
  return app.pb.collection("hubs").getFullList({ sort: "name", requestKey: null });
}

export const field = (label, ...children) => t.div({ className: "field" }, t.label({}, () => tr(label)), ...children);
// same, with an "Optional" tag after the label
export const optionalField = (label, ...children) =>
  t.div({ className: "field" }, t.label({}, () => tr(label), " ", t.span({ className: "ps-optional" }, () => tr("common.optional"))), ...children);

// A hub <select>. opts: [{id, name}] (static array or function returning one).
export function hubSelect({ value, options, onChange, disabled }) {
  return t.select(
    { value, disabled, onchange: (e) => onChange(e.target.value) },
    () => options().map((h) => t.option({ value: h.id, selected: () => value() === h.id }, h.name)),
  );
}
