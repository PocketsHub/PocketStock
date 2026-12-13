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

const loaded = (async () => {
  i18n = await import(base("lib/i18n.js"));
  nav = await import(base("lib/nav.js"));
  (await import(base("lib/pwa.js"))).setupPwa(base);
  home = await import(base("pages/home.js"));
  products = await import(base("pages/products.js"));
  pageMods = {
    "#/stock/levels": (await import(base("pages/stock.js"))).pageStock,
    "#/stock/in": (await import(base("pages/stockin.js"))).pageStockIn,
    "#/stock/transfers": (await import(base("pages/transfers.js"))).pageTransfers,
    "#/stock/adjustments": (await import(base("pages/adjustments.js"))).pageAdjustments,
    "#/stock/sale": (await import(base("pages/sale.js"))).pageSale,
    "#/stock/sales": (await import(base("pages/sales.js"))).pageSales,
    "#/stock/hubs": (await import(base("pages/hubs.js"))).pageHubs,
    "#/stock/staff": (await import(base("pages/staff.js"))).pageStaff,
    "#/stock/settings": (await import(base("pages/settings.js"))).pageSettings,
    "#/stock/reports": (await import(base("pages/reports.js"))).pageReports,
    "#/stock/scan": (await import(base("pages/scan.js"))).pageScan,
    "#/stock/labels": (await import(base("pages/labels.js"))).pageLabels,
  };

  // language: staff.language, else localStorage, else en
  const rec = app.pb.authStore.record;
  let lang = "en";
  try {
    lang = localStorage.getItem("psLang") || "en";
  } catch (_) { /* no storage */ }
  if (rec?.collectionName === "staff" && rec.language) lang = rec.language;
  i18n.applyLang(lang);
  await nav.loadHub(); // pages read currentHub() in init(), so it must be known before any page starts
  app.pb.authStore.onChange((_, r) => {
    if (r?.collectionName === "staff" && r.language && r.language !== i18n.getLang()) i18n.applyLang(r.language);
    nav.loadHub();
  });
  S.ready = true;
  (await import(base("lib/shell.js"))).mountShell({ toggleLang });
})();

const tr = (key) => (S.ready ? i18n.tr(key) : "");
const can = (name) => () => S.ready && nav.can[name];

// styles + branding (logo, favicon)
document.head.appendChild(t.link({ rel: "stylesheet", href: base("style.css"), onload: () => document.dispatchEvent(new Event("ps:styles")) }));
app.store.headerLogo = base("icons/logo-white.svg");
app.store.favicon = base("icons/favicon-64.png");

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
    { className: "ps-login-footer" },
    t.button({ type: "button", className: "btn sm transparent", hidden: () => !S.ready, onclick: toggleLang },
      t.i({ className: "ri-translate-2", ariaHidden: true }),
      t.span({ className: "txt" }, () => tr("lang.toggle"))),
  );

app.store.extraNav.push({ href: "#/stock", icon: "ri-home-4-line", label: () => tr("nav.home"), visible: () => true });
for (const [href, key, icon, visible] of pages) {
  app.store.extraNav.push({ href, icon, label: () => tr(key), visible });
}
app.store.extraNav.push({ href: "#/lang", icon: "ri-translate-2", label: () => tr("lang.toggle"), visible: () => true });
