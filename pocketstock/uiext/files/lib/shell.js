// App shell: a side menu and top bar on wide screens, a bottom tab bar and a "More" sheet
// on phones. All are built from lib/navmodel.js and only show while someone is signed in.
import { tr } from "./i18n.js";
import { can, currentHub } from "./nav.js";
import { visibleGroups, moreGroups, currentEntry, tabItems, isCurrent } from "./navmodel.js";
import { openSheet } from "./sheet.js";
import { installEntry } from "./installui.js";
import { avatar, icon, segmented } from "./ui.js";

const nav = store({ hash: window.location.hash, menu: false, online: navigator.onLine !== false });
window.addEventListener("hashchange", () => { nav.hash = window.location.hash; nav.menu = false; });
window.addEventListener("online", () => (nav.online = true));
window.addEventListener("offline", () => (nav.online = false));

const LOGO = new URL("../icons/logo.svg", import.meta.url).href;

const signedIn = () => !!(app.store._ready && app.store.showHeader && app.store.superuser?.id);
const userName = () => {
  const r = app.store.superuser;
  return r?.name || r?.username || r?.email || "";
};
const userRole = () => {
  const r = app.store.superuser;
  if (r?.collectionName !== "staff") return tr("reports.superuser");
  return (r.roles || []).map((x) => tr("role." + x)).join(tr("common.comma") + " ");
};
// "Seller, Maârif" / "Administrator, all hubs"
const userPlace = () => [userRole(), currentHub()?.name || (can.manageAdmin ? tr("more.every_hub") : "")].filter(Boolean).join(tr("common.comma") + " ");

// technical pages (collections, logs, settings) for superusers only; their labels stay English
const systemLinks = () => (app.store.isSuperuser ? app.store.headerLinks.map((l) => ({ href: l.href, label: l.label, icon: l.icon })) : []);
const label = (item) => (item.key ? tr(item.key) : item.label);

// tapping the tab you are on goes back to the top of the page, as in native apps
function toTop(e) {
  e.preventDefault();
  const smooth = !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  document.querySelectorAll(".ps-page.page, .ps-page .page-content").forEach((el) => el.scrollTo?.({ top: 0, behavior: smooth ? "smooth" : "auto" }));
}

function navLink(item, { onclick, className = "ps-nav-link", after = null, tab = false } = {}) {
  const current = () => isCurrent(item.href, nav.hash);
  return t.a(
    {
      href: item.href,
      className: () => className + (current() ? " active" : ""),
      ariaCurrent: () => (current() ? "page" : null),
      onclick: (e) => {
        if (tab && window.location.hash === item.href) return toTop(e);
        onclick?.(e);
      },
    },
    icon(item.icon),
    t.span({ className: "txt" }, () => label(item)),
    after,
  );
}

const THEMES = [["light", "ri-sun-line", "more.theme_light"], ["dark", "ri-moon-line", "more.theme_dark"], ["", "ri-contrast-2-line", "more.theme_auto"]];
const themeChoice = () => segmented(
  THEMES.map(([v, name, key]) => [v, [icon(name), t.span({}, () => tr(key))]]),
  { value: () => app.store.userColorScheme || "", onChange: (v) => (app.store.userColorScheme = v), label: () => tr("more.theme") },
);

const signOutButton = (className, onclick) =>
  t.button({ type: "button", className, onclick }, icon("ri-logout-box-r-line"), t.span({ className: "txt" }, () => tr("header.logout")));

function sidebar(toggleLang) {
  const group = (title, items) => t.div({ className: "ps-nav-group" },
    title ? t.span({ className: "ps-nav-heading" }, title) : "", items.map((i) => navLink(i)));
  return t.aside(
    { className: "ps-sidebar", hidden: () => !signedIn(), "aria-label": () => tr("nav.menu") },
    t.a({ href: "#/stock", className: "ps-brand" }, t.img({ src: LOGO, alt: "" }), t.span({}, "PocketStock")),
    t.nav({ className: "ps-sidebar-nav" },
      () => visibleGroups(can).map((g) => group(g.key === "nav.group_overview" ? "" : () => tr(g.key), g.items)),
      () => (systemLinks().length ? group(() => tr("nav.group_system"), systemLinks()) : "")),
    t.div({ className: "ps-sidebar-foot" },
      installEntry("ps-nav-link"),
      t.button({ type: "button", className: "ps-nav-link", onclick: toggleLang }, icon("ri-translate-2"), t.span({ className: "txt" }, () => tr("lang.toggle"))),
      t.div({ className: "ps-user" },
        () => (nav.menu
          ? t.div({ className: "ps-user-menu" },
              t.span({ className: "ps-nav-heading" }, () => tr("more.theme")),
              themeChoice(),
              signOutButton("ps-nav-link is-danger", () => { nav.menu = false; app.pb.authStore.clear(); }))
          : ""),
        t.button({ type: "button", className: "ps-user-row", "aria-expanded": () => String(nav.menu), title: () => tr("more.account"), onclick: () => (nav.menu = !nav.menu) },
          () => avatar(userName()),
          t.span({ className: "ps-row-main" }, t.strong({}, () => userName()), t.span({ className: "ps-row-sub" }, () => userRole())),
          icon("ri-more-line")))),
  );
}

function topbar() {
  const place = () => {
    const e = currentEntry(nav.hash);
    if (e) return { group: tr(e.group), page: tr(e.key), href: e.href };
    const s = systemLinks().find((l) => isCurrent(l.href, nav.hash) || nav.hash.startsWith(l.href));
    return { group: s ? tr("nav.group_system") : "", page: s?.label || "" };
  };
  return t.header(
    { className: "ps-topbar", hidden: () => !signedIn() },
    t.nav({ className: "ps-crumbs", "aria-label": () => tr("nav.where") },
      () => { const p = place(); return [p.group ? t.span({}, p.group) : "", p.group ? icon("ri-arrow-right-s-line") : "", t.strong({}, p.page)]; }),
    t.a({ href: "#/stock/scan", className: "ps-find" }, icon("ri-search-line"), t.span({}, () => tr("nav.find")), icon("ri-qr-scan-2-line")),
    () => (can.sell && !isCurrent("#/stock/sale", nav.hash)
      ? t.a({ href: "#/stock/sale", className: "btn sm ps-soft" }, icon("ri-add-line"), t.span({ className: "txt" }, () => tr("nav.sale")))
      : ""),
  );
}

function openMore(toggleLang) {
  openSheet({
    title: () => tr("nav.more"),
    className: "ps-more-sheet",
    body: (close) => {
      const group = (key, items) => t.div({ className: "ps-more-group" },
        t.span({ className: "ps-label" }, () => tr(key)),
        t.div({ className: "ps-rows is-card" }, items.map((i) => navLink(i, { onclick: close, className: "ps-row ps-more-link", after: icon("ri-arrow-right-s-line ps-row-more") }))));
      return [
        t.div({ className: "ps-more-user" }, avatar(userName(), "is-large"),
          t.div({ className: "ps-row-main" }, t.strong({}, userName()), t.span({ className: "ps-row-sub" }, () => userPlace()))),
        () => moreGroups(can).map((g) => group(g.key, g.items)),
        systemLinks().length ? group("nav.group_system", systemLinks()) : "",
        t.div({ className: "ps-more-group" }, t.span({ className: "ps-label" }, () => tr("more.theme")), themeChoice()),
        t.div({ className: "ps-more-actions" },
          t.button({ type: "button", className: "btn ps-line-btn", onclick: () => { toggleLang(); } }, icon("ri-translate-2"), t.span({ className: "txt" }, () => tr("lang.toggle"))),
          installEntry("btn ps-line-btn")),
        signOutButton("btn transparent danger ps-signout", () => signOut(close)),
      ];
    },
  });
}

// Sign out after the sheet's Back step has been taken back, so that step can't undo the move to the login page.
function signOut(close) {
  const done = () => app.pb.authStore.clear();
  if (history.state?.psSheet) {
    window.addEventListener("popstate", done, { once: true });
    close();
  } else {
    close();
    done();
  }
}

function tabbar(toggleLang) {
  const inTabs = () => tabItems(can).some((i) => isCurrent(i.href, nav.hash));
  return t.nav(
    { className: "ps-tabbar", hidden: () => !signedIn(), "aria-label": () => tr("nav.menu") },
    () => tabItems(can).map((i) => navLink(i, { className: "ps-tab" + (i.primary ? " ps-tab-primary" : ""), tab: true })),
    t.button({ type: "button", className: () => "ps-tab" + (inTabs() ? "" : " active"), "aria-haspopup": "dialog", onclick: () => openMore(toggleLang) },
      icon("ri-menu-line"), t.span({ className: "txt" }, () => tr("nav.more"))),
  );
}

export function mountShell({ toggleLang }) {
  watch(() => signedIn(), (on) => document.body.classList.toggle("ps-shell", !!on));
  document.body.append(
    sidebar(toggleLang), topbar(), tabbar(toggleLang),
    t.div({ className: "ps-offline", role: "status", hidden: () => nav.online || !signedIn() }, icon("ri-wifi-off-line"), t.span({}, () => tr("app.offline"))),
  );
  document.addEventListener("ps:more", () => openMore(toggleLang)); // the avatar on the phone's home page
  // the account menu closes when clicking elsewhere or with Esc
  document.addEventListener("pointerdown", (e) => { if (nav.menu && !e.target.closest?.(".ps-user")) nav.menu = false; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") nav.menu = false; });
}
