// The PocketStock menu, shared by the desktop sidebar, the phone tab bar and the "More" sheet.
// Pure (no DOM): `can` is the role object from lib/nav.js (or a plain object in tests).

// [href, label key, icon, visible(can)]
export const GROUPS = [
  {
    key: "nav.group_overview",
    items: [
      ["#/stock", "nav.home", "ri-home-5-line", () => true],
      ["#/stock/scan", "nav.scan", "ri-qr-scan-2-line", () => true],
    ],
  },
  {
    key: "nav.group_sell",
    items: [
      ["#/stock/sale", "nav.sale", "ri-shopping-bag-3-line", (c) => c.sell],
      ["#/stock/sales", "nav.sales", "ri-file-list-3-line", (c) => c.sell || c.cancelSale],
    ],
  },
  {
    key: "nav.group_stock",
    items: [
      ["#/stock/levels", "nav.stock", "ri-stack-line", () => true],
      ["#/stock/in", "nav.stockin", "ri-inbox-archive-line", (c) => c.stockIn],
      ["#/stock/transfers", "nav.transfers", "ri-truck-line", (c) => c.transfer],
      ["#/stock/adjustments", "nav.adjustments", "ri-scales-3-line", (c) => c.adjust],
    ],
  },
  {
    key: "nav.group_catalog",
    items: [
      ["#/stock/products", "nav.products", "ri-price-tag-3-line", () => true],
      ["#/stock/labels", "nav.labels", "ri-barcode-box-line", () => true],
    ],
  },
  {
    key: "nav.group_admin",
    items: [
      ["#/stock/reports", "nav.reports", "ri-line-chart-line", (c) => c.reports],
      ["#/stock/hubs", "nav.hubs", "ri-store-2-line", (c) => c.manageAdmin],
      ["#/stock/staff", "nav.staff", "ri-team-line", (c) => c.manageAdmin],
      ["#/stock/settings", "nav.settings", "ri-settings-3-line", (c) => c.manageAdmin],
    ],
  },
];

const toItem = ([href, key, icon]) => ({ href, key, icon });

// Groups with only the items this role can open (empty groups dropped).
export function visibleGroups(can) {
  return GROUPS.map((g) => ({ key: g.key, items: g.items.filter((i) => i[3](can)).map(toItem) })).filter((g) => g.items.length);
}

// The menu entry of the current page with its group's key, or null (used by the breadcrumb).
export function currentEntry(hash) {
  for (const g of GROUPS) {
    const i = g.items.find((x) => isCurrent(x[0], hash));
    if (i) return { group: g.key, ...toItem(i) };
  }
  return null;
}

// The "More" sheet on phones: everything that is not already a tab, with selling and stock together.
export function moreGroups(can) {
  const tabs = new Set(tabItems(can).map((i) => i.href));
  const out = [];
  for (const g of visibleGroups(can)) {
    const key = g.key === "nav.group_sell" || g.key === "nav.group_stock" ? "nav.group_work" : g.key;
    const items = g.items.filter((i) => !tabs.has(i.href));
    if (!items.length) continue;
    const same = out.find((x) => x.key === key);
    if (same) same.items.push(...items);
    else out.push({ key, items });
  }
  return out;
}

// The phone tab bar: 4 links around the scan button, plus "More".
// Sellers (and admins) get "New sale"; everyone else gets "Products".
export function tabItems(can) {
  const fourth = can.sell ? ["#/stock/sale", "nav.sale_short", "ri-shopping-bag-3-line"] : ["#/stock/products", "nav.products", "ri-price-tag-3-line"];
  return [
    { href: "#/stock", key: "nav.home", icon: "ri-home-5-line" },
    { href: "#/stock/levels", key: "nav.stock_short", icon: "ri-stack-line" },
    { href: "#/stock/scan", key: "nav.scan", icon: "ri-qr-scan-2-line", primary: true },
    { href: fourth[0], key: fourth[1], icon: fourth[2] },
  ];
}

// Is `href` the current page? Home only matches itself; other links also match their sub pages.
export function isCurrent(href, hash) {
  const h = String(hash || "").split("?")[0].replace(/\/+$/, "");
  if (href === "#/stock") return h === "#/stock" || h === "" || h === "#" || h === "#/";
  return h === href || h.startsWith(href + "/");
}

// Columns for the wide quick-action grid: 3 to 5 per row, picked so the last row is as full as
// possible (9 tiles make 3 rows of 3, 8 make 2 rows of 4), never one tile left alone.
export function quickColumns(n) {
  if (n <= 5) return Math.max(n, 1);
  let best = 3;
  for (const c of [3, 4, 5]) if ((c - (n % c)) % c < (best - (n % best)) % best) best = c;
  return best;
}
