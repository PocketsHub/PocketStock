// "Install app": the menu entry, the banner on the phone's home page and the step-by-step help.
import { tr } from "./i18n.js";
import { openSheet } from "./sheet.js";
import { mode, install } from "./pwa.js";
import { icon } from "./ui.js";

const ICON = new URL("../icons/icon-192.png", import.meta.url).href;
const HIDE_KEY = "psInstallHidden";
const state = store({ hidden: (() => { try { return !!localStorage.getItem(HIDE_KEY); } catch (_) { return false; } })() });

// the steps to install by hand, per browser: [icon, text key]
const STEPS = {
  ios: [["ri-share-2-line", "install.ios_1"], ["ri-add-box-line", "install.ios_2"], ["ri-check-line", "install.ios_3"]],
  menu: [["ri-more-2-line", "install.menu_1"], ["ri-download-2-line", "install.menu_2"], ["ri-check-line", "install.menu_3"]],
};

function showHelp(m) {
  openSheet({
    title: () => tr("app.install"),
    className: "ps-small",
    body: () => t.div({ className: "ps-install-help" },
      t.div({ className: "ps-install-app" },
        t.img({ src: ICON, alt: "" }),
        t.div({}, t.strong({}, "PocketStock"), t.small({}, () => tr("install.lead")))),
      t.ol({ className: "ps-steps" }, STEPS[m].map(([name, key]) => t.li({}, icon(name), t.span({}, () => tr(key))))),
      window.isSecureContext ? "" : t.p({ className: "ps-note" }, icon("ri-lock-line"), t.span({}, () => tr("app.install_https")))),
  });
}

const start = () => {
  const m = mode();
  if (m === "prompt") install();
  else if (m !== "installed") showHelp(m);
};

// nothing once the app is installed
export function installEntry(className) {
  return () => (mode() === "installed"
    ? ""
    : t.button({ type: "button", className, onclick: start }, icon("ri-smartphone-line"), t.span({ className: "txt" }, () => tr("app.install"))));
}

// Phones and tablets, until it is installed or put away
export function installBanner() {
  const touch = globalThis.matchMedia?.("(pointer: coarse)").matches;
  const hide = () => {
    state.hidden = true;
    try { localStorage.setItem(HIDE_KEY, "1"); } catch (_) { /* asked again next time */ }
  };
  return () => (!touch || state.hidden || mode() === "installed" || !window.isSecureContext
    ? ""
    : t.aside({ className: "ps-install-banner", "aria-label": () => tr("app.install") },
        t.img({ src: ICON, alt: "" }),
        t.div({ className: "ps-row-main" }, t.strong({}, () => tr("install.banner")), t.span({ className: "ps-row-sub" }, () => tr("install.lead"))),
        t.button({ type: "button", className: "btn sm", onclick: start }, t.span({ className: "txt" }, () => tr("install.button"))),
        t.button({ type: "button", className: "ps-install-hide", title: () => tr("install.later"), "aria-label": () => tr("install.later"), onclick: hide }, icon("ri-close-line"))));
}
