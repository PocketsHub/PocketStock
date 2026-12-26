// Shared building blocks for a consistent look across the PocketStock pages.
import { tr } from "./i18n.js";
import { GROUPS, tabItems, isCurrent } from "./navmodel.js";
import { can } from "./nav.js";
import { initial, stockLevel, toneOf } from "./viewlogic.js";

const ICONS = Object.fromEntries(GROUPS.flatMap((g) => g.items.map(([, key, icon]) => [key, icon])));

// icon of a menu entry by its label key ("nav.sale" -> "ri-shopping-bag-3-line")
export function navIcon(key) {
  return ICONS[key] || "ri-apps-2-line";
}

// Is this a phone-sized screen? Reactive, so lists switch between rows and tables when it changes.
const phoneMedia = globalThis.matchMedia?.("(max-width: 640px)");
const view = typeof store === "function" ? store({ phone: !!phoneMedia?.matches }) : { phone: false };
phoneMedia?.addEventListener?.("change", (e) => (view.phone = e.matches));
export const isPhone = () => view.phone;

export const icon = (name) => t.i({ className: name, ariaHidden: true });

// Page title with a one-line description ("sub." + the key's name), and any actions (buttons) on the
// other side. Options, as the first argument after the key:
//   back:  () => handler | null   a page with its own inner step (a form over its list) closes that first
//   title: () => text | ""        replaces the title while an inner step is open
//   sub:   () => text | node | "" replaces the description
export function pageHeader(key, ...actions) {
  const opts = actions[0] && actions[0].constructor === Object ? actions.shift() : {};
  const sub = "sub." + String(key).replace(/^nav\./, "");
  // pages that are not in the phone tab bar get a back arrow there (an installed app has no browser Back)
  const inTab = tabItems(can).some((i) => isCurrent(i.href, window.location.hash));
  const local = () => opts.back?.() || null;
  const showBack = () => !inTab || !!local();
  return t.header(
    { className: () => "ps-head" + (showBack() ? " has-back" : "") + (local() ? " is-inner" : "") },
    () => (showBack()
      ? t.button({
          type: "button", className: "ps-back", title: () => tr("common.back"), "aria-label": () => tr("common.back"),
          onclick: () => { const h = local(); if (h) h(); else goBack(); },
        }, icon("ri-arrow-left-line"))
      : ""),
    t.div(
      { className: "ps-head-text" },
      t.h1({}, () => opts.title?.() || tr(key)),
      () => {
        const own = opts.sub?.();
        if (own) return t.p({ className: "ps-head-sub" }, own);
        return tr(sub) !== sub ? t.p({ className: "ps-head-sub" }, () => tr(sub)) : "";
      },
    ),
    t.div({ className: "ps-head-actions" }, ...actions),
  );
}

// Friendly "nothing here yet" block
export function emptyState(iconName, textKey, params, ...extra) {
  return t.div({ className: "ps-empty" }, t.span({ className: "ps-empty-icon" }, icon(iconName)), t.p({}, () => tr(textKey, params)), ...extra);
}

// A white card with a title and something small on the other side (a link, a badge, a count)
export function panel(title, { aside = null, className = "" } = {}, ...children) {
  return t.section(
    { className: "ps-panel " + className },
    title ? t.div({ className: "ps-panel-head" }, t.h2({}, title), aside) : "",
    ...children,
  );
}

export function badge(text, tone = "", { dot = false, icon: name = "" } = {}) {
  return t.span({ className: "ps-badge" + (tone ? " is-" + tone : "") + (dot ? " has-dot" : "") }, name ? icon(name) : "", t.span({}, text));
}

export const activeBadge = (active) => badge(() => tr(active ? "common.active" : "common.inactive"), active ? "ok" : "", { dot: active });

// a quantity: plain when fine, an amber or red pill when low or out
export function qtyBadge(quantity) {
  const level = stockLevel(quantity);
  const text = String(quantity || 0);
  return level === "ok" ? t.span({ className: "ps-num" }, text) : badge(text, level === "low" ? "warn" : "danger");
}

// The small picture of a product: its photo, or a tile in the product's own calm colour
export function thumb({ name = "", product = null, icon: iconName = "ri-price-tag-3-line", large = false } = {}) {
  const cls = "ps-thumb" + (large ? " is-large" : "");
  if (product?.image) {
    return t.img({ className: cls, alt: "", loading: "lazy", src: app.pb.files.getURL({ collectionId: "products", collectionName: "products", ...product }, product.image, { thumb: "100x100" }) });
  }
  return t.span({ className: `${cls} tone-${toneOf(product?.name || name)}`, ariaHidden: true }, icon(iconName));
}

// "Linen shirt · M · White" -> the product in bold, the rest quiet
export function itemName(label) {
  const [first, ...rest] = String(label || "").split(" · ");
  return t.span({ className: "ps-item-label" }, t.strong({}, first), rest.length ? t.span({}, " · " + rest.join(" · ")) : "");
}

export const avatar = (name, cls = "") => t.span({ className: "ps-avatar " + cls, ariaHidden: true }, initial(name));

// Money with a small currency: "8 460.00" + "MAD"
export function moneyText(text, currency) {
  const s = String(text);
  const cur = currency && s.endsWith(" " + currency) ? currency : "";
  return [t.span({}, cur ? s.slice(0, -cur.length - 1) : s), cur ? t.small({}, " " + cur) : ""];
}

// A number card. label/value/note: text, node or function; extra: a chart under it
export function kpi({ label, value, note = "", extra = "" }) {
  return t.div({ className: "ps-kpi" },
    t.span({ className: "ps-kpi-label" }, label),
    t.strong({ className: "ps-kpi-value" }, value),
    t.span({ className: "ps-kpi-note" }, note),
    extra);
}

// "↑ 12%" pill for a change in percent (null: nothing to compare with)
export function delta(percent) {
  if (percent === null || percent === undefined) return "";
  const up = percent > 0;
  return t.span({ className: "ps-badge " + (up ? "is-ok" : ""), dir: "ltr" },
    percent ? icon(up ? "ri-arrow-up-line" : "ri-arrow-down-line") : "", t.span({}, Math.abs(percent) + "%"));
}

// One choice out of a few. options: [[value, label, disabled?]]
export function segmented(options, { value, onChange, label, className = "" }) {
  return t.div(
    { className: "ps-seg " + className, role: "group", "aria-label": label },
    options.map(([v, text, disabled]) =>
      t.button({
        type: "button", className: () => "ps-seg-btn" + (value() === v ? " active" : ""), "aria-pressed": () => String(value() === v),
        disabled: disabled || false, onclick: () => onChange(v),
      }, text)),
  );
}

// Filter chips with a count. options: [[value, label, count]]
export function chips(options, { value, onChange, label }) {
  return t.div({ className: "ps-chips", role: "group", "aria-label": label },
    options.map(([v, text, count]) =>
      t.button({ type: "button", className: () => "ps-chip" + (value() === v ? " active" : ""), "aria-pressed": () => String(value() === v), onclick: () => onChange(v) },
        t.span({}, text), t.b({}, count))));
}

// On/off switch with a title and an optional line under it
export function toggle({ id, checked, onChange, label, hint, disabled }) {
  return t.label({ className: "ps-toggle", htmlFor: id },
    t.input({ id, type: "checkbox", role: "switch", checked, disabled: disabled || false, onchange: (e) => onChange(e.target.checked) }),
    t.span({ className: "ps-toggle-text" }, t.span({}, label), hint ? t.small({}, hint) : ""));
}

export const errorBox = (get) => () => (get() ? t.div({ className: "ps-error", role: "alert" }, icon("ri-error-warning-line"), t.span({}, get())) : "");
export const loadingRow = () => t.p({ className: "ps-loading" }, t.span({ className: "loader sm" }), t.span({}, () => tr("common.loading")));
export const notAllowed = () => emptyState("ri-lock-line", "common.not_allowed");

// Back to the previous screen inside the app, or Home when the app was opened straight on this page.
// Each in-app history step is numbered (psIdx) so "is there a screen to go back to" is known.
let lastIdx = 0;
let replacing = false; // a replaced step keeps its number
if (typeof window !== "undefined" && window.history) {
  const h = window.history;
  if (h.state?.psIdx == null) h.replaceState({ ...(h.state || {}), psIdx: 0 }, "");
  lastIdx = h.state?.psIdx || 0;
  window.addEventListener("hashchange", () => {
    if (h.state?.psIdx == null) h.replaceState({ ...(h.state || {}), psIdx: replacing ? lastIdx : lastIdx + 1 }, "");
    replacing = false;
    lastIdx = h.state.psIdx;
  });
  window.addEventListener("popstate", () => { if (h.state?.psIdx != null) lastIdx = h.state.psIdx; });
}

export function goBack() {
  if (window.history.state?.psIdx > 0) window.history.back();
  else {
    replacing = window.location.hash !== "#/stock";
    window.location.replace("#/stock");
  }
}
