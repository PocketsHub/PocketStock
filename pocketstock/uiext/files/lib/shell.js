// App shell: a side menu on wide screens, a bottom tab bar (with a big Scan button) and a "More" sheet
// on phones. Both are built from lib/navmodel.js and only show while someone is signed in.
import { tr } from "./i18n.js";
import { can, currentHub } from "./nav.js";
import { visibleGroups, tabItems, isCurrent } from "./navmodel.js";
import { openSheet } from "./sheet.js";
import { mode as installMode, install } from "./pwa.js";

const nav = store({ hash: window.location.hash });
window.addEventListener("hashchange", () => (nav.hash = window.location.hash));

const signedIn = () => !!(app.store._ready && app.store.showHeader && app.store.superuser?.id);
const userName = () => {
  const r = app.store.superuser;
  return r?.name || r?.username || r?.email || "";
};

// technical pages (collections, logs, settings) for superusers only; their labels stay English
const systemLinks = () => (app.store.isSuperuser ? app.store.headerLinks.map((l) => ({ href: l.href, label: l.label, icon: l.icon })) : []);

function navLink(item, { onclick, className = "ps-nav-link", fillWhenCurrent = false } = {}) {
  const current = () => isCurrent(item.href, nav.hash);
  return t.a(
    {
      href: item.href,
      className: () => className + (current() ? " active" : ""),
      ariaCurrent: () => (current() ? "page" : null),
      onclick,
    },
    // tabs show the filled icon when current, like a native tab bar
    t.i({ className: () => (fillWhenCurrent && current() ? item.icon.replace(/-line$/, "-fill") : item.icon), ariaHidden: true }),
    t.span({ className: "txt" }, () => (item.key ? tr(item.key) : item.label)),
  );
}

function installEntry(className) {
  return () => {
    const m = installMode();
    if (m === "installed") return "";
    if (m === "prompt") {
      return t.button({ type: "button", className, onclick: () => install() },
        t.i({ className: "ri-install-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("app.install")));
    }
    return t.button({ type: "button", className, onclick: () => showInstallHelp(m) },
      t.i({ className: "ri-smartphone-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("app.install")));
  };
}

function showInstallHelp(m) {
  openSheet({
    title: () => tr("app.install"),
    body: () => t.div({ className: "ps-install-help" },
      t.img({ src: new URL("../icons/icon-192.png", import.meta.url).href, alt: "", className: "ps-install-icon" }),
      t.p({}, () => tr(m === "ios" ? "app.install_ios" : "app.install_menu")),
      window.isSecureContext ? "" : t.p({ className: "txt-hint" }, () => tr("app.install_https"))),
  });
}

function sidebar(toggleLang) {
  return t.aside(
    { className: "ps-sidebar", hidden: () => !signedIn(), "aria-label": () => tr("nav.menu") },
    t.a({ href: "#/stock", className: "ps-brand" },
      t.img({ src: new URL("../icons/logo-white.svg", import.meta.url).href, alt: "" }),
      t.span({}, "PocketStock")),
    t.nav({ className: "ps-sidebar-nav" },
      () => visibleGroups(can).map((g) => t.div({ className: "ps-nav-group" },
        t.span({ className: "ps-nav-heading" }, () => tr(g.key)),
        g.items.map((i) => navLink(i)))),
      () => (systemLinks().length
        ? t.div({ className: "ps-nav-group" }, t.span({ className: "ps-nav-heading" }, () => tr("nav.group_system")), systemLinks().map((i) => navLink(i)))
        : "")),
    t.div({ className: "ps-sidebar-foot" },
      installEntry("ps-nav-link"),
      t.button({ type: "button", className: "ps-nav-link", onclick: toggleLang },
        t.i({ className: "ri-translate-2", ariaHidden: true }), t.span({ className: "txt" }, () => tr("lang.toggle")))),
  );
}

function openMore(toggleLang) {
  openSheet({
    title: () => tr("nav.more"),
    className: "ps-more-sheet",
    body: (close) => [
      t.div({ className: "ps-more-user" },
        t.span({ className: "ps-avatar", ariaHidden: true }, (userName()[0] || "?").toUpperCase()),
        t.div({}, t.strong({}, userName()), currentHub() ? t.small({ className: "txt-hint" }, currentHub().name) : "")),
      visibleGroups(can).map((g) => t.div({ className: "ps-more-group" },
        t.span({ className: "ps-nav-heading" }, () => tr(g.key)),
        t.div({ className: "ps-more-grid" }, g.items.map((i) => navLink(i, { onclick: close, className: "ps-more-link" }))))),
      systemLinks().length
        ? t.div({ className: "ps-more-group" }, t.span({ className: "ps-nav-heading" }, () => tr("nav.group_system")),
            t.div({ className: "ps-more-grid" }, systemLinks().map((i) => navLink(i, { onclick: close, className: "ps-more-link" }))))
        : "",
      t.div({ className: "ps-more-theme" },
        t.span({ className: "ps-nav-heading" }, () => tr("more.theme")),
        t.div({ className: "ps-seg", role: "group", "aria-label": () => tr("more.theme") },
          [["light", "ri-sun-line", "more.theme_light"], ["dark", "ri-moon-line", "more.theme_dark"], ["", "ri-contrast-2-line", "more.theme_auto"]].map(([value, icon, key]) =>
            t.button({
              type: "button", className: () => "ps-seg-btn" + ((app.store.userColorScheme || "") === value ? " active" : ""),
              "aria-pressed": () => String((app.store.userColorScheme || "") === value),
              onclick: () => (app.store.userColorScheme = value),
            }, t.i({ className: icon, ariaHidden: true }), " ", t.span({}, () => tr(key)))))),
      t.div({ className: "ps-more-actions" },
        installEntry("btn secondary"),
        t.button({ type: "button", className: "btn secondary", onclick: () => { toggleLang(); } },
          t.i({ className: "ri-translate-2", ariaHidden: true }), t.span({ className: "txt" }, () => tr("lang.toggle"))),
        t.button({ type: "button", className: "btn transparent danger", onclick: () => signOut(close) },
          t.i({ className: "ri-logout-circle-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("header.logout")))),
    ],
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
    () => tabItems(can).map((i) => navLink(i, { className: "ps-tab" + (i.primary ? " ps-tab-primary" : ""), fillWhenCurrent: !i.primary })),
    t.button({ type: "button", className: () => "ps-tab" + (inTabs() ? "" : " active"), "aria-haspopup": "dialog", onclick: () => openMore(toggleLang) },
      t.i({ className: () => (inTabs() ? "ri-menu-line" : "ri-menu-fill"), ariaHidden: true }), t.span({ className: "txt" }, () => tr("nav.more"))),
  );
}

export function mountShell({ toggleLang }) {
  watch(() => signedIn(), (on) => document.body.classList.toggle("ps-shell", !!on));
  document.body.append(sidebar(toggleLang), tabbar(toggleLang));
}
