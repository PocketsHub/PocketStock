// Small shared building blocks for a consistent look across the PocketStock pages.
import { tr } from "./i18n.js";
import { GROUPS, tabItems, isCurrent } from "./navmodel.js";
import { can } from "./nav.js";

const ICONS = Object.fromEntries(GROUPS.flatMap((g) => g.items.map(([, key, icon]) => [key, icon])));

// icon of a menu entry by its label key ("nav.sale" -> "ri-shopping-bag-3-line")
export function navIcon(key) {
  return ICONS[key] || "ri-apps-2-line";
}

// Page title with the page's menu icon and a one-line description ("sub." + the key's name),
// followed by any actions (buttons) on the other side.
export function pageHeader(key, ...actions) {
  const sub = "sub." + String(key).replace(/^nav\./, "");
  // pages that are not in the phone tab bar get a back arrow there (an installed app has no browser Back)
  const back = !tabItems(can).some((i) => isCurrent(i.href, window.location.hash));
  return t.header(
    { className: "page-header ps-head" + (back ? " has-back" : "") },
    back
      ? t.button({ type: "button", className: "btn transparent circle ps-back", title: () => tr("common.back"), "aria-label": () => tr("common.back"), onclick: goBack },
          t.i({ className: "ri-arrow-left-line", ariaHidden: true }))
      : "",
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

// Back to the previous screen, or Home when the app was opened straight on this page.
export function goBack() {
  if (window.history.length > 1) window.history.back();
  else window.location.hash = "#/stock";
}
