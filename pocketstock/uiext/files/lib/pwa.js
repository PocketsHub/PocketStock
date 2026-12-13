// Install support ("Add to Home Screen"): manifest + icons + service worker registration, and the
// install prompt state used by the "Install app" menu entry.

// What the install entry should offer: "installed" (already running as an app), "prompt" (the
// browser gave us its install prompt), "ios" (Safari: Share > Add to Home Screen) or "menu" (use
// the browser menu). Pure, for tests.
export function installMode({ standalone, hasPrompt, ua }) {
  if (standalone) return "installed";
  if (hasPrompt) return "prompt";
  if (/iphone|ipad|ipod/i.test(ua || "") || (/macintosh/i.test(ua || "") && /mobile/i.test(ua || ""))) return "ios";
  return "menu";
}

// The dashboard root ("/_/") that the service worker controls, from the page address.
export function scopePath(href) {
  return new URL(".", String(href).split("#")[0]).pathname;
}

const state = typeof store === "function"
  ? store({ prompt: null, standalone: false })
  : { prompt: null, standalone: false };

export function mode() {
  return installMode({ standalone: state.standalone, hasPrompt: !!state.prompt, ua: navigator.userAgent });
}

export async function install() {
  const p = state.prompt;
  if (!p) return false;
  state.prompt = null;
  window.__psInstallPrompt = null;
  p.prompt();
  try {
    return (await p.userChoice)?.outcome === "accepted";
  } catch (_) {
    return false;
  }
}

// Where a long press may still open the system menu (copy/paste) in the installed app. Pure, for tests.
export function allowsContextMenu(target) {
  return !!target?.closest?.("input, textarea, [contenteditable], .ps-code, .txt-code, code, .ps-hist-item, .ps-sale-detail")
    || !!globalThis.getSelection?.()?.toString();
}

function addHead(tag, attrs) {
  const sel = Object.entries(attrs).filter(([k]) => k === "rel" || k === "name").map(([k, v]) => `${tag}[${k}="${v}"]`)[0];
  if (sel && document.head.querySelector(sel)) return;
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.head.appendChild(el);
}

// base(path) -> URL of an extension file
export function setupPwa(base) {
  // edge-to-edge on phones with a notch; the shell pads itself with the safe-area insets
  const vp = document.head.querySelector('meta[name="viewport"]');
  if (vp && !vp.content.includes("viewport-fit")) vp.content += ", viewport-fit=cover";

  addHead("link", { rel: "manifest", href: base("manifest.json") });
  addHead("link", { rel: "apple-touch-icon", href: base("icons/apple-touch-icon.png") });
  addHead("meta", { name: "apple-mobile-web-app-capable", content: "yes" });
  addHead("meta", { name: "mobile-web-app-capable", content: "yes" });
  addHead("meta", { name: "apple-mobile-web-app-title", content: "PocketStock" });
  addHead("meta", { name: "apple-mobile-web-app-status-bar-style", content: "default" });
  // the phone's status bar takes the header's colour, and numbers (prices, stock) don't turn into phone links
  addHead("meta", { name: "theme-color", content: "#ffffff" });
  // the colour of the bar behind the status bar (--psBar in style.css); before the stylesheet has
  // loaded, the same values by colour scheme
  const themeColor = () => {
    const dark = document.documentElement.getAttribute("data-color-scheme") === "dark";
    const c = getComputedStyle(document.documentElement).getPropertyValue("--psBar").trim() || (dark ? "#1b1b1b" : "#ffffff");
    // every theme-color tag, the admin's own included (it resets its tag when settings load)
    document.head.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      if (m.getAttribute("content") !== c) m.setAttribute("content", c);
    });
  };
  themeColor();
  window.addEventListener("load", themeColor);
  document.addEventListener("ps:styles", themeColor);
  globalThis.matchMedia?.("(max-width: 1023.98px)").addEventListener?.("change", themeColor);
  new MutationObserver(themeColor).observe(document.documentElement, { attributes: true, attributeFilter: ["data-color-scheme"] });
  new MutationObserver(themeColor).observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ["content"] });

  // a home-screen shortcut (Scan, New sale) opens its page even when the app is already open
  window.launchQueue?.setConsumer?.((params) => {
    const hash = params?.targetURL ? new URL(params.targetURL).hash : "";
    if (hash && hash !== window.location.hash) window.location.hash = hash;
  });
  addHead("meta", { name: "format-detection", content: "telephone=no" });

  const media = window.matchMedia?.("(display-mode: standalone), (display-mode: minimal-ui)");
  state.standalone = !!(media?.matches || navigator.standalone);
  const markStandalone = () => document.documentElement.classList.toggle("ps-standalone", state.standalone);
  media?.addEventListener?.("change", (e) => { state.standalone = e.matches; markStandalone(); });
  markStandalone();

  // installed on a phone: a long press shows no browser menu, except where text is typed or selected
  document.addEventListener("contextmenu", (e) => {
    if (state.standalone && globalThis.matchMedia?.("(pointer: coarse)").matches && !allowsContextMenu(e.target)) e.preventDefault();
  });

  if (window.__psInstallPrompt) state.prompt = window.__psInstallPrompt;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // show our own "Install app" entry instead of the mini-infobar
    state.prompt = e;
  });
  window.addEventListener("appinstalled", () => {
    state.prompt = null;
    window.__psInstallPrompt = null;
    state.standalone = true;
  });

  // service workers need https (or localhost); without one the app still works, just not installable
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker
      .register(base("sw.js"), { scope: scopePath(window.location.href), updateViaCache: "none" })
      .catch((err) => console.warn("PocketStock: service worker not registered", err));
  }
}
