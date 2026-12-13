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
  // optional first argument { back: () => handler | null }: a page with its own inner step (a form
  // over its list) closes that step first
  const opts = actions[0] && actions[0].constructor === Object && "back" in actions[0] ? actions.shift() : {};
  const sub = "sub." + String(key).replace(/^nav\./, "");
  // pages that are not in the phone tab bar get a back arrow there (an installed app has no browser Back)
  const inTab = tabItems(can).some((i) => isCurrent(i.href, window.location.hash));
  const local = () => opts.back?.() || null;
  const showBack = () => !inTab || !!local();
  return t.header(
    { className: () => "page-header ps-head" + (showBack() ? " has-back" : "") },
    () => (showBack()
      ? t.button({
          type: "button", className: "btn transparent circle ps-back", title: () => tr("common.back"), "aria-label": () => tr("common.back"),
          onclick: () => { const h = local(); if (h) h(); else goBack(); },
        }, t.i({ className: "ri-arrow-left-line", ariaHidden: true }))
      : ""),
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
