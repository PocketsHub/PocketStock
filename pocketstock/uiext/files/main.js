// NOTE: the dashboard marks itself ready (routes locked) when this script's `load` event fires, which is
// BEFORE top-level awaits finish. So every route/nav registration below happens synchronously; the lib and
// page modules are imported lazily and the registered handlers wait for them.
const base = (p) => app.pb.buildURL("/_/extensions/pocketstock/" + p);
const S = store({ ready: false }); // flips once the lib modules are loaded (makes labels/visibility reactive)
let i18n, nav, home, products, pageMods;

// keep the browser's install prompt for our own "Install app" entry (it can fire before lib/pwa.js loads)
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  window.__psInstallPrompt = e;
});

// The start screen covers the dashboard until PocketStock's own layout, styles and first page are there;
// without it the admin's plain bar and an empty page show for as long as the files take to load.
// This runs before the dashboard draws anything. Styled here, as style.css is one of those files.
document.head.appendChild(t.style({}, `
.ps-splash { position: fixed; inset: 0; z-index: 99998; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px; padding: 24px; text-align: center; font-size: 15px; background: #fbfbf8; color: #55584c; transition: opacity .16s; }
.ps-splash.is-done { opacity: 0; pointer-events: none; }
.ps-splash svg { display: block; width: 84px; height: 84px; }
.ps-splash .b { animation: ps-splash-bar 2.8s cubic-bezier(.3,1.3,.5,1) infinite backwards; }
.ps-splash .s { transform-origin: 48px 69px; animation: ps-splash-shelf 2.8s ease-out infinite; }
.ps-splash .l { animation: ps-splash-lean 2.8s ease-in-out infinite; }
.ps-splash-bar { position: relative; overflow: hidden; width: 112px; height: 4px; border-radius: 4px; background: #e6e8dc; }
.ps-splash-bar::after { content: ""; position: absolute; inset-block: 0; left: 0; width: 40%; border-radius: 4px; background: #4f5f0f; animation: ps-splash 1.1s ease-in-out infinite alternate; }
.ps-splash p { margin: 0; }
.ps-splash button { min-height: 48px; padding: 0 24px; border: 0; border-radius: 12px; background: #1f2a0e; color: #fff; font: inherit; cursor: pointer; }
.ps-splash-slow { display: flex; flex-direction: column; align-items: center; gap: 12px; }
.ps-splash-slow[hidden] { display: none; }
html[data-color-scheme="dark"] .ps-splash { background: #12160d; color: #b9bda9; }
html[data-color-scheme="dark"] .ps-splash .t { fill: #2b3a14; }
html[data-color-scheme="dark"] .ps-splash-bar { background: #2b3120; }
html[data-color-scheme="dark"] .ps-splash-bar::after { background: #c5d17f; }
html[data-color-scheme="dark"] .ps-splash button { background: #c5d17f; color: #1f2a0e; }
@keyframes ps-splash { to { left: 60%; } }
/* the logo: bars drop onto the shelf one after another and the last one leans */
@keyframes ps-splash-bar { 0% { transform: translateY(-26px); opacity: 0; } 18%, 90% { transform: none; opacity: 1; } 100% { transform: none; opacity: 0; } }
@keyframes ps-splash-shelf { 0% { transform: scaleX(.1); } 10%, 92% { transform: none; } 100% { transform: scaleX(.1); } }
@keyframes ps-splash-lean { 0%, 28% { transform: rotate(0deg); } 38% { transform: rotate(-17deg); } 46%, 100% { transform: rotate(-14deg); } }
@media (prefers-reduced-motion: reduce) { .ps-splash :is(.b, .s, .l) { animation: none; } .ps-splash-bar::after { animation: none; width: 100%; opacity: .6; } }
`));
const splashSlow = t.div({ className: "ps-splash-slow", hidden: true },
  t.p({}, "Slow connection, still loading…"),
  t.p({ dir: "rtl", lang: "ar" }, "الاتصال بطيء، جارٍ التحميل…"),
  t.button({ type: "button", onclick: () => startAgain() }, "Try again · إعادة المحاولة"));
const splash = t.div({ className: "ps-splash", role: "status", "aria-label": "PocketStock" },
  t.div({ ariaHidden: true, innerHTML: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect class="t" width="96" height="96" rx="26" fill="#1f2a0e"/><g fill="#c5d17f"><rect class="s" x="19" y="67" width="58" height="5" rx="2.5"/><rect class="b" style="animation-delay:0.00s" x="23" y="32" width="7" height="33" rx="1.5"/><rect class="b" style="animation-delay:0.08s" x="33" y="38" width="4" height="27" rx="1.5"/><rect class="b" style="animation-delay:0.16s" x="40" y="28" width="10" height="37" rx="1.5"/><rect class="b" style="animation-delay:0.24s" x="53" y="35" width="5" height="30" rx="1.5"/><g class="l" style="transform-origin:71.5px 65px;transform:rotate(-14deg)"><rect class="b" style="animation-delay:0.32s" x="68" y="32" width="7" height="33" rx="1.5"/></g></g></svg>' }),
  t.div({ className: "ps-splash-bar", ariaHidden: true }),
  splashSlow);
document.body.appendChild(splash);
const slowTimer = setTimeout(() => (splashSlow.hidden = false), 12000);
function endSplash() {
  clearTimeout(slowTimer);
  splash.classList.add("is-done");
  setTimeout(() => splash.remove(), 200);
}

// A file that can't be loaded at start (weak signal) would leave a blank page: reload, at most 3 times,
// then say so with a button. Only used while starting, so no typed data can be lost.
const RETRY_KEY = "psStartRetries";
let failed = false;
function startAgain() {
  try { sessionStorage.removeItem(RETRY_KEY); } catch (_) { /* no storage */ }
  window.location.reload();
}
function startFailed(err) {
  if (failed) return;
  failed = true;
  console.warn("PocketStock could not start", err);
  let n = 3; // no storage: can't count, so don't reload by itself
  try {
    n = Number(sessionStorage.getItem(RETRY_KEY)) || 0;
    sessionStorage.setItem(RETRY_KEY, String(n + 1));
  } catch (_) { /* no storage */ }
  if (n < 3) return void setTimeout(() => window.location.reload(), 700 * (n + 1));
  endSplash();
  // both languages: the texts may be what failed to load. Styled here, as style.css may have failed too.
  document.body.appendChild(t.div(
    { role: "alert", className: "ps-start-failed", style: "position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;font-size:16px;background:#fbfbf8;color:#1a1b17" },
    t.p({ style: "margin:0" }, "PocketStock couldn't load. Check your connection."),
    t.p({ style: "margin:0", dir: "rtl", lang: "ar" }, "تعذّر تحميل PocketStock. تحقق من اتصالك."),
    t.button({ type: "button", style: "min-height:48px;padding:0 24px;border:0;border-radius:12px;background:#1f2a0e;color:#fff;font:inherit;cursor:pointer", onclick: startAgain }, "Try again · إعادة المحاولة"),
  ));
}

// Every module, asked for at once. Left to the imports inside them the browser finds them one after
// another, which takes seconds on a phone. tests/start.test.mjs checks that no file is missing here.
const LIBS = [
  "adminlogic", "api", "barcode", "catalog", "charts", "handoff", "historyView", "i18n", "installui",
  "labelDesigner", "labels", "linePicker", "lines", "lookup", "money", "nav", "navmodel", "pdf", "pickerlogic",
  "pwa", "receiptImage", "reportlogic", "reportview", "salelogic", "scanlogic", "scanner", "sheet", "shell",
  "ui", "viewlogic",
];
const PAGES = {
  "#/stock/levels": ["stock", "pageStock"],
  "#/stock/in": ["stockin", "pageStockIn"],
  "#/stock/transfers": ["transfers", "pageTransfers"],
  "#/stock/adjustments": ["adjustments", "pageAdjustments"],
  "#/stock/sale": ["sale", "pageSale"],
  "#/stock/sales": ["sales", "pageSales"],
  "#/stock/hubs": ["hubs", "pageHubs"],
  "#/stock/staff": ["staff", "pageStaff"],
  "#/stock/settings": ["settings", "pageSettings"],
  "#/stock/reports": ["reports", "pageReports"],
  "#/stock/scan": ["scan", "pageScan"],
  "#/stock/labels": ["labels", "pageLabels"],
};

const loaded = (async () => {
  const lib = {};
  const hub = import(base("lib/nav.js")).then((m) => m.loadHub()); // pages read currentHub() in init(), so it must be known before any page starts
  const [homeMod, productsMod, pageList] = await Promise.all([
    import(base("pages/home.js")),
    import(base("pages/products.js")),
    Promise.all(Object.entries(PAGES).map(async ([href, [file, name]]) => [href, (await import(base(`pages/${file}.js`)))[name]])),
    ...["en", "ar"].map((l) => import(base(`i18n/${l}.js`))),
    ...LIBS.map(async (name) => { lib[name] = await import(base(`lib/${name}.js`)); }),
  ]);
  i18n = lib.i18n;
  nav = lib.nav;
  home = homeMod;
  products = productsMod;
  pageMods = Object.fromEntries(pageList);
  lib.pwa.setupPwa(base);

  // language: staff.language, else localStorage, else en
  const rec = app.pb.authStore.record;
  let lang = "en";
  try {
    lang = localStorage.getItem("psLang") || "en";
  } catch (_) { /* no storage */ }
  if (rec?.collectionName === "staff" && rec.language) lang = rec.language;
  i18n.applyLang(lang);
  await hub;
  app.pb.authStore.onChange((_, r) => {
    if (r?.collectionName === "staff" && r.language && r.language !== i18n.getLang()) i18n.applyLang(r.language);
    nav.loadHub();
  });
  S.ready = true;
  lib.shell.mountShell({ toggleLang });
})();

const tr = (key) => (S.ready ? i18n.tr(key) : "");
const can = (name) => () => S.ready && nav.can[name];

// The stylesheet can be asked for again after a short drop of the network. The modules can't: the
// browser remembers a failed import, so only a reload of the page (startFailed) gets those.
async function loadStyles(tries = 3) {
  for (let n = 1; ; n++) {
    const link = t.link({ rel: "stylesheet", href: base("style.css") });
    const ok = await new Promise((resolve) => {
      link.onload = () => resolve(true);
      link.onerror = () => resolve(false);
      document.head.appendChild(link);
    });
    if (ok) return void document.dispatchEvent(new Event("ps:styles"));
    link.remove();
    if (n === tries) throw new Error("style.css");
    await new Promise((resolve) => setTimeout(resolve, 400 * n));
  }
}

// styles + branding (logo, favicon)
const styled = loadStyles();
// the count starts again only once everything has loaded, so one missing file can't reload forever
Promise.all([loaded, styled]).then(() => {
  try { sessionStorage.removeItem(RETRY_KEY); } catch (_) { /* no storage */ }
  // the first page follows at once; don't wait for it longer than a moment
  const until = performance.now() + 1500;
  const check = () => (document.querySelector(".app .page") || performance.now() > until ? endSplash() : setTimeout(check, 30));
  check();
}, startFailed);
app.store.headerLogo = app.store.mainLogo = base("icons/logo.svg");
app.store.favicon = base("icons/favicon-64.png");

// the light theme is the default; Dark or Auto can be chosen in the menu and is then kept on this device
try {
  if (!localStorage.getItem("psThemeInit")) {
    localStorage.setItem("psThemeInit", "1");
    if (!localStorage.getItem("pbColorScheme")) app.store.userColorScheme = "light";
  }
} catch (_) { /* no storage */ }

// login + routing hooks
app.store.loginCollections = ["staff", "_superusers"];
app.routes.fallbackPath = app.routes.homePath = "#/stock";

// [href, nav key, icon, visible]
const pages = [
  ["#/stock/levels", "nav.stock", "ri-stack-line", () => true],
  ["#/stock/products", "nav.products", "ri-price-tag-3-line", () => true],
  ["#/stock/in", "nav.stockin", "ri-inbox-archive-line", can("stockIn")],
  ["#/stock/transfers", "nav.transfers", "ri-truck-line", can("transfer")],
  ["#/stock/sale", "nav.sale", "ri-shopping-bag-3-line", can("sell")],
  ["#/stock/sales", "nav.sales", "ri-file-list-3-line", () => S.ready && (nav.can.sell || nav.can.cancelSale)],
  ["#/stock/adjustments", "nav.adjustments", "ri-scales-3-line", can("adjust")],
  ["#/stock/hubs", "nav.hubs", "ri-store-2-line", can("manageAdmin")],
  ["#/stock/staff", "nav.staff", "ri-team-line", can("manageAdmin")],
  ["#/stock/settings", "nav.settings", "ri-settings-3-line", can("manageAdmin")],
  ["#/stock/reports", "nav.reports", "ri-line-chart-line", can("reports")],
  ["#/stock/scan", "nav.scan", "ri-qr-scan-2-line", () => true],
  ["#/stock/labels", "nav.labels", "ri-barcode-box-line", () => true],
];

// routes (pages from later tasks replace the placeholders)
app.routes.authOnly("#/stock", async () => {
  await loaded;
  return home.pageHome();
});
for (const [href, key] of pages) {
  app.routes.authOnly(href, async () => {
    await loaded;
    if (href === "#/stock/products") return products.pageProducts();
    if (pageMods[href]) return pageMods[href]();
    return home.pageSoon(key)();
  });
}

// language toggle: the nav link's click is handled here (default prevented), so it never adds a
// history entry and Back never lands on it. The "#/lang" route only catches a typed/bookmarked URL
// and replaces its own entry.
const toggleLang = () => S.ready && i18n.setLang(i18n.getLang() === "ar" ? "en" : "ar");
let prevHash = "#/stock";
window.addEventListener("hashchange", (e) => {
  const old = new URL(e.oldURL).hash;
  if (old && old !== "#/lang") prevHash = old;
});
document.addEventListener("click", (e) => {
  const a = e.target.closest?.('a[href="#/lang"]');
  if (!a) return;
  e.preventDefault();
  toggleLang();
}, true);
app.routes.authOnly("#/lang", async () => {
  await loaded;
  toggleLang();
  window.location.replace(window.location.href.split("#")[0] + prevHash);
  return t.div({ className: "page" });
});

// login page (generic ui hooks, see app.store.uiText / loginFooter): translated texts + a language
// toggle that works before sign-in (localStorage only; setLang saves to the server once signed in)
const UI_TEXT_KEYS = [
  "login.title", "login.identity", "login.password", "login.submit", "login.next", "login.show_password",
  "login.hide_password", "login.forgot_password", "login.invalid_credentials",
  "header.logout", "header.color_scheme", "header.color_light", "header.color_dark", "header.color_auto",
];
for (const key of UI_TEXT_KEYS) app.store.uiText[key] = () => (S.ready ? i18n.tr(key) : undefined);
app.store.loginFooter = () =>
  t.div(
    { className: "ps-login-footer", hidden: () => !S.ready },
    t.p({ className: "ps-login-hint" }, () => tr("login.hint")),
    t.button({ type: "button", className: "ps-login-lang", onclick: toggleLang },
      t.i({ className: "ri-translate-2", ariaHidden: true }),
      t.span({}, () => tr("lang.toggle"))),
    // wide screens: a picture of what the app does (a printed label and the stock behind it)
    t.aside({ className: "ps-login-art", ariaHidden: true },
      t.div({ className: "ps-art-stage" },
        t.div({ className: "ps-art-label", dir: "ltr" }, t.strong({}, "Linen shirt"), t.small({}, "White / M"), t.i({}), t.code({}, "PS000102")),
        t.div({ className: "ps-art-stock", dir: "ltr" }, [["Main hub", 42], ["Downtown", 8], ["Market", 3]].map(([n, q]) => t.div({}, t.span({}, n), t.b({}, String(q)))))),
      t.h2({}, () => tr("login.tagline")),
      t.p({}, () => tr("login.tagline_sub"))),
  );

app.store.extraNav.push({ href: "#/stock", icon: "ri-home-4-line", label: () => tr("nav.home"), visible: () => true });
for (const [href, key, icon, visible] of pages) {
  app.store.extraNav.push({ href, icon, label: () => tr(key), visible });
}
app.store.extraNav.push({ href: "#/lang", icon: "ri-translate-2", label: () => tr("lang.toggle"), visible: () => true });
