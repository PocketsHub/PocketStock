// Small shared building blocks for a consistent look across the PocketStock pages.
import { tr } from "./i18n.js";
import { GROUPS } from "./navmodel.js";

const ICONS = Object.fromEntries(GROUPS.flatMap((g) => g.items.map(([, key, icon]) => [key, icon])));

// icon of a menu entry by its label key ("nav.sale" -> "ri-shopping-bag-3-line")
export function navIcon(key) {
  return ICONS[key] || "ri-apps-2-line";
}

// Page title with the page's menu icon and a one-line description ("sub." + the key's name),
// followed by any actions (buttons) on the other side.
export function pageHeader(key, ...actions) {
  const sub = "sub." + String(key).replace(/^nav\./, "");
  return t.header(
    { className: "page-header ps-head" },
    t.span({ className: "ps-head-icon", ariaHidden: true }, t.i({ className: navIcon(key) })),
    t.div(
      { className: "ps-head-text" },
      t.h5({}, () => tr(key)),
      () => (tr(sub) !== sub ? t.small({ className: "ps-head-sub" }, () => tr(sub)) : ""),
    ),
    ...actions,
  );
}

// Friendly "nothing here yet" block
export function emptyState(icon, textKey, params, ...extra) {
  return t.div({ className: "ps-empty" }, t.i({ className: icon, ariaHidden: true }), t.p({}, () => tr(textKey, params)), ...extra);
}
