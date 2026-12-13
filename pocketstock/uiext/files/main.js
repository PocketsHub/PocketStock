// NOTE: the dashboard marks itself ready (routes locked) when this script's `load` event fires, which is
// BEFORE top-level awaits finish. So every route/nav registration below happens synchronously; the lib and
// page modules are imported lazily and the registered handlers wait for them.
const base = (p) => app.pb.buildURL("/_/extensions/pocketstock/" + p);
const S = store({ ready: false }); // flips once the lib modules are loaded (makes labels/visibility reactive)
let i18n, nav, home, products, pageMods;
const loaded = (async () => {
  i18n = await import(base("lib/i18n.js"));
  nav = await import(base("lib/nav.js"));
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
  };

  // language: staff.language, else localStorage, else en
  const rec = app.pb.authStore.record;
  let lang = "en";
  try {
    lang = localStorage.getItem("psLang") || "en";
  } catch (_) { /* no storage */ }
  if (rec?.collectionName === "staff" && rec.language) lang = rec.language;
  i18n.applyLang(lang);
  nav.loadHub();
  app.pb.authStore.onChange((_, r) => {
    if (r?.collectionName === "staff" && r.language && r.language !== i18n.getLang()) i18n.applyLang(r.language);
    nav.loadHub();
  });
  S.ready = true;
})();

const tr = (key) => (S.ready ? i18n.tr(key) : "");
const can = (name) => () => S.ready && nav.can[name];

// styles
document.head.appendChild(t.link({ rel: "stylesheet", href: base("style.css") }));

// login + routing hooks
app.store.loginCollections = ["staff", "_superusers"];
app.routes.fallbackPath = app.routes.homePath = "#/stock";

// [href, nav key, icon, visible]
const pages = [
  ["#/stock/levels", "nav.stock", "ri-stack-line", () => true],
  ["#/stock/products", "nav.products", "ri-t-shirt-line", () => true],
  ["#/stock/in", "nav.stockin", "ri-download-2-line", can("stockIn")],
  ["#/stock/transfers", "nav.transfers", "ri-arrow-left-right-line", can("transfer")],
  ["#/stock/sale", "nav.sale", "ri-shopping-cart-2-line", can("sell")],
  ["#/stock/sales", "nav.sales", "ri-receipt-line", () => true],
  ["#/stock/adjustments", "nav.adjustments", "ri-equalizer-line", can("adjust")],
  ["#/stock/hubs", "nav.hubs", "ri-store-2-line", can("manageAdmin")],
  ["#/stock/staff", "nav.staff", "ri-team-line", can("manageAdmin")],
  ["#/stock/settings", "nav.settings", "ri-settings-3-line", can("manageAdmin")],
  ["#/stock/reports", "nav.reports", "ri-bar-chart-box-line", can("reports")],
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

// language toggle: a nav link to a route that flips the language and returns to the previous page
let prevHash = "#/stock";
let lastHash = window.location.hash;
window.addEventListener("hashchange", () => {
  if (lastHash !== "#/lang") prevHash = lastHash;
  lastHash = window.location.hash;
});
app.routes.authOnly("#/lang", async () => {
  await loaded;
  i18n.setLang(i18n.getLang() === "ar" ? "en" : "ar");
  window.location.hash = prevHash && prevHash !== "#/lang" ? prevHash : "#/stock";
  return t.div({ className: "page" });
});

app.store.extraNav.push({ href: "#/stock", icon: "ri-home-4-line", label: () => tr("nav.home"), visible: () => true });
for (const [href, key, icon, visible] of pages) {
  app.store.extraNav.push({ href, icon, label: () => tr(key), visible });
}
app.store.extraNav.push({ href: "#/lang", icon: "ri-translate-2", label: () => tr("lang.toggle"), visible: () => true });
