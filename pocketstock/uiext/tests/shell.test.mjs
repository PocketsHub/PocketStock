import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { GROUPS, visibleGroups, tabItems, isCurrent, quickColumns, moreGroups, currentEntry } from "../files/lib/navmodel.js";
import { installMode, scopePath } from "../files/lib/pwa.js";
import en from "../files/i18n/en.js";
import ar from "../files/i18n/ar.js";

const none = { manageAdmin: false, editProducts: false, stockIn: false, transfer: false, sell: false, cancelSale: false, adjust: false, reports: false };
const all = Object.fromEntries(Object.keys(none).map((k) => [k, true]));
const hrefs = (groups) => groups.flatMap((g) => g.items.map((i) => i.href));

test("menu shows only what the role can open", () => {
  assert.deepEqual(hrefs(visibleGroups(none)), ["#/stock", "#/stock/scan", "#/stock/levels", "#/stock/products", "#/stock/labels"]);
  assert.equal(hrefs(visibleGroups(all)).length, GROUPS.flatMap((g) => g.items).length);
  const seller = hrefs(visibleGroups({ ...none, sell: true }));
  assert.ok(seller.includes("#/stock/sale") && seller.includes("#/stock/sales") && !seller.includes("#/stock/hubs"));
  assert.ok(hrefs(visibleGroups({ ...none, cancelSale: true })).includes("#/stock/sales"));
  assert.ok(!visibleGroups(none).some((g) => g.key === "nav.group_admin"));
});

test("tab bar keeps scan in the middle and swaps sale for products", () => {
  const sell = tabItems({ ...none, sell: true });
  assert.equal(sell.length, 4);
  assert.equal(sell[2].href, "#/stock/scan");
  assert.ok(sell[2].primary);
  assert.equal(sell[3].href, "#/stock/sale");
  assert.equal(tabItems(none)[3].href, "#/stock/products");
});

test("current page matching", () => {
  assert.ok(isCurrent("#/stock", "#/stock"));
  assert.ok(isCurrent("#/stock", ""));
  assert.ok(!isCurrent("#/stock", "#/stock/levels"));
  assert.ok(isCurrent("#/stock/sales", "#/stock/sales?id=1"));
  assert.ok(isCurrent("#/stock/sales", "#/stock/sales/"));
  assert.ok(!isCurrent("#/stock/sale", "#/stock/sales"));
});

test("every menu label exists in both languages", () => {
  const keys = new Set([...GROUPS.map((g) => g.key), ...GROUPS.flatMap((g) => g.items.map((i) => i[1])), ...tabItems(all).map((i) => i.key), ...tabItems(none).map((i) => i.key)]);
  for (const k of keys) {
    assert.ok(en[k], "en " + k);
    assert.ok(ar[k], "ar " + k);
  }
});

test("install mode", () => {
  assert.equal(installMode({ standalone: true, hasPrompt: true, ua: "" }), "installed");
  assert.equal(installMode({ standalone: false, hasPrompt: true, ua: "Android" }), "prompt");
  assert.equal(installMode({ standalone: false, hasPrompt: false, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)" }), "ios");
  assert.equal(installMode({ standalone: false, hasPrompt: false, ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X) Mobile/15E148" }), "ios");
  assert.equal(installMode({ standalone: false, hasPrompt: false, ua: "Mozilla/5.0 (X11; Linux x86_64) Firefox" }), "menu");
});

test("service worker scope is the dashboard root", () => {
  assert.equal(scopePath("https://shop.example/_/#/stock/scan"), "/_/");
  assert.equal(scopePath("http://localhost:8090/_/"), "/_/");
  assert.equal(scopePath("https://x.example/sub/_/index.html#/"), "/sub/_/");
});

test("manifest and icons", () => {
  const url = new URL("../files/", import.meta.url);
  const m = JSON.parse(readFileSync(new URL("manifest.json", url), "utf8"));
  assert.equal(m.display, "standalone");
  assert.ok(m.name && m.short_name && m.start_url && m.scope);
  // relative to /_/extensions/pocketstock/manifest.json, the scope is the dashboard root
  assert.equal(new URL(m.scope, "https://h.example/_/extensions/pocketstock/manifest.json").pathname, "/_/");
  assert.ok(m.icons.some((i) => i.sizes === "192x192") && m.icons.some((i) => i.sizes === "512x512"));
  assert.ok(m.icons.some((i) => (i.purpose || "").includes("maskable")));
  for (const i of [...m.icons, ...(m.shortcuts || []).flatMap((s) => s.icons || [])]) {
    const buf = readFileSync(new URL(i.src, url));
    assert.equal(buf.subarray(1, 4).toString(), "PNG", i.src);
    const [w, h] = i.sizes.split("x").map(Number);
    assert.equal(buf.readUInt32BE(16), w, i.src);
    assert.equal(buf.readUInt32BE(20), h, i.src);
  }
  assert.ok(existsSync(new URL("sw.js", url)));
  assert.ok(existsSync(new URL("icons/apple-touch-icon.png", url)));
});

test("service worker only handles GETs for the dashboard's own files", () => {
  const sw = readFileSync(new URL("../files/sw.js", import.meta.url), "utf8");
  assert.match(sw, /req\.method !== "GET"\) return/);
  assert.match(sw, /!url\.pathname\.startsWith\(scopeURL\.pathname\)\) return/);
});

test("page header icons come from the menu, and every page has a description", async () => {
  const { navIcon } = await import("../files/lib/ui.js");
  assert.equal(navIcon("nav.sale"), "ri-shopping-bag-3-line");
  assert.equal(navIcon("nav.labels"), "ri-barcode-box-line");
  assert.equal(navIcon("nav.unknown"), "ri-apps-2-line");
  for (const g of GROUPS) for (const [, key] of g.items) {
    if (key === "nav.home") continue;
    const sub = "sub." + key.slice(4);
    assert.ok(en[sub], "en " + sub);
    assert.ok(ar[sub], "ar " + sub);
  }
});

test("quick actions never leave one tile alone on the last row", () => {
  const cols = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => [n, quickColumns(n)]));
  assert.deepEqual(cols, { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 3, 7: 4, 8: 4, 9: 3, 10: 5, 11: 3, 12: 3 });
  for (let n = 2; n <= 12; n++) assert.notEqual(n % quickColumns(n), 1, `n=${n}`);
});

test("the More sheet has every page that is not a tab, once", () => {
  for (const can of [none, all, { ...none, sell: true }, { ...none, stockIn: true, editProducts: true, transfer: true }]) {
    const shown = [...tabItems(can).map((i) => i.href), ...hrefs(moreGroups(can))].sort();
    assert.deepEqual(shown, hrefs(visibleGroups(can)).sort());
    for (const g of moreGroups(can)) assert.ok(en[g.key] && ar[g.key], g.key);
  }
});

test("the breadcrumb knows the group of each page", () => {
  for (const g of GROUPS) {
    for (const [href] of g.items) assert.equal(currentEntry(href).group, g.key, href);
  }
  assert.equal(currentEntry("#/collections"), null);
});

test("files saved for a start without a network exist", () => {
  const sw = readFileSync(new URL("../files/sw.js", import.meta.url), "utf8");
  const list = [...sw.match(/const SHELL = \[([\s\S]*?)\]/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(list.length > 5);
  for (const f of list) assert.ok(existsSync(new URL("../files/" + f, import.meta.url)), f);
});

test("install screenshots exist with the sizes the manifest gives", () => {
  const { screenshots } = JSON.parse(readFileSync(new URL("../files/manifest.json", import.meta.url), "utf8"));
  assert.deepEqual([...new Set(screenshots.map((s) => s.form_factor))].sort(), ["narrow", "wide"]);
  for (const s of screenshots) {
    const png = readFileSync(new URL("../files/" + s.src, import.meta.url));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, s.sizes, s.src);
  }
});
