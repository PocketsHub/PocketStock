// Bottom sheet in a simulated phone browser (jsdom + the dashboard's shablon build): the Back button
// closes an open sheet, and closing it any other way takes its history step back.
// Skipped when jsdom isn't installed.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { dragDecision } from "../files/lib/sheet.js";
import { allowsContextMenu } from "../files/lib/pwa.js";

let JSDOM = null;
try { ({ JSDOM } = await import("jsdom")); } catch (_) { /* skipped below */ }

const root = new URL("../../../", import.meta.url).pathname;
const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));

test("dragging a sheet down far enough closes it", () => {
  assert.equal(dragDecision(10, 600), "settle");
  assert.equal(dragDecision(119, 600), "settle");
  assert.equal(dragDecision(130, 600), "close");
  assert.equal(dragDecision(60, 200), "close"); // short sheets close after a quarter of their height
  assert.equal(dragDecision(40, 600, 0.9), "close"); // a quick flick
  assert.equal(dragDecision(10, 600, 0.9), "settle"); // too short to be a flick
});

function phone() {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "https://shop.test/_/#/stock", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.eval(fs.readFileSync(root + "ui/public/libs/shablon/shablon.iife.js", "utf8"));
  // jsdom has no showModal and no media queries
  w.HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute("open", ""); };
  w.HTMLDialogElement.prototype.close ??= function () { this.removeAttribute("open"); this.dispatchEvent(new w.Event("close")); };
  w.matchMedia = (q) => ({ matches: q.includes("coarse") || q.includes("max-width") || q.includes("reduce"), addEventListener() {} });
  for (const k of ["t", "store", "watch"]) globalThis[k] = w[k];
  for (const k of ["window", "document", "history", "location", "HTMLElement", "Node", "MutationObserver", "Event", "navigator", "localStorage", "matchMedia", "getComputedStyle"]) {
    Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
  }
  return w;
}

test("the Back button closes a sheet; closing it otherwise leaves no extra history step", { skip: !JSDOM && "jsdom not installed" }, async () => {
  const w = phone();
  const { openSheet } = await import("../files/lib/sheet.js");
  const start = w.history.length;
  let closed = 0;
  openSheet({ title: () => "Scan", body: () => t.p({}, "hi"), onClose: () => closed++ });
  assert.equal(w.history.length, start + 1);
  assert.ok(w.document.querySelector("dialog.ps-sheet"));

  w.history.back(); // the phone's Back button
  await tick();
  assert.equal(closed, 1);
  assert.equal(w.document.querySelector("dialog.ps-sheet"), null);
  assert.equal(w.location.hash, "#/stock"); // still on the same page

  // closed by its own button: the history step is taken back, the page stays
  openSheet({ title: () => "Scan", body: () => t.p({}, "hi"), onClose: () => closed++ });
  w.document.querySelector(".ps-sheet-close").click();
  await tick();
  assert.equal(closed, 2);
  assert.equal(w.history.state, null);
  assert.equal(w.location.hash, "#/stock");

  // closed by a link inside it: the link is still followed after the step is taken back
  openSheet({ title: () => "More", body: (close) => t.a({ href: "#/stock/sale", className: "go", onclick: close }, "Sale") });
  w.document.querySelector("a.go").click();
  await tick(80);
  assert.equal(closed, 2);
  assert.equal(w.document.querySelector("dialog.ps-sheet"), null);
  assert.equal(w.location.hash, "#/stock/sale");
  w.history.back(); // Back from the new page returns to the old page, not to a sheet
  await tick();
  assert.equal(w.location.hash, "#/stock");
});

test("closing a sheet on top of another keeps the one below open", { skip: !JSDOM && "jsdom not installed" }, async () => {
  const w = phone();
  const { openSheet } = await import("../files/lib/sheet.js");
  const log = [];
  openSheet({ title: () => "More", body: () => t.p({}, "more"), onClose: () => log.push("more") });
  const closeHelp = openSheet({ title: () => "Help", body: () => t.p({}, "help"), onClose: () => log.push("help") });
  closeHelp();
  await tick();
  assert.deepEqual(log, ["help"]);
  assert.equal(w.document.querySelectorAll("dialog.ps-sheet").length, 1);
  w.history.back(); // Back now closes the one below
  await tick();
  assert.deepEqual(log, ["help", "more"]);
  assert.equal(w.history.state, null);
});

test("long press shows the system menu only on text fields and codes", { skip: !JSDOM && "jsdom not installed" }, () => {
  const w = phone();
  w.document.body.innerHTML = '<button id="b">Save</button><input id="i"><span class="ps-code" id="c">TSH01</span><nav id="n"><a href="#/x" id="a">x</a></nav>';
  const $ = (id) => w.document.getElementById(id);
  assert.equal(allowsContextMenu($("b")), false);
  assert.equal(allowsContextMenu($("a")), false);
  assert.equal(allowsContextMenu($("i")), true);
  assert.equal(allowsContextMenu($("c")), true);
});

test("the back arrow goes to the previous screen, or Home when there is none", { skip: !JSDOM && "jsdom not installed" }, async () => {
  const w = phone();
  w.location.hash = "#/stock/hubs"; // opened straight on a page
  await tick();
  globalThis.app = { store: {} };
  const { goBack } = await import("../files/lib/ui.js");
  assert.equal(w.history.state.psIdx, 0);
  goBack(); // nothing before it in the app: Home, without leaving the app
  await tick();
  assert.equal(w.location.hash, "#/stock");
  w.location.hash = "#/stock/staff";
  await tick();
  assert.equal(w.history.state.psIdx, 1);
  goBack();
  await tick();
  assert.equal(w.location.hash, "#/stock");
});

test("a form over a list is its own screen: Back returns to the list at its scroll position", { skip: !JSDOM && "jsdom not installed" }, async () => {
  const w = phone();
  w.requestAnimationFrame = globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
  w.document.body.innerHTML = '<div class="page ps-page"><div class="page-content"></div></div>';
  const pg = w.document.querySelector(".ps-page");
  const { innerScreen } = await import("../files/lib/sheet.js");
  const data = store({ mode: "list" });
  innerScreen({ isOpen: () => data.mode === "form", onBack: () => { data.mode = "list"; } });
  pg.scrollTop = 300;
  const before = w.history.length;
  data.mode = "form";
  await tick();
  assert.equal(pg.scrollTop, 0);
  assert.equal(w.history.length, before + 1);
  w.history.back(); // the phone's Back
  await tick();
  assert.equal(data.mode, "list");
  assert.equal(pg.scrollTop, 300);
  // closing it with Cancel takes its step back too
  data.mode = "form";
  await tick();
  data.mode = "list";
  await tick(80);
  assert.equal(w.history.state?.psForm, undefined);
});

test("leaving a page with its form open leaves no step behind and stops the screen", { skip: !JSDOM && "jsdom not installed" }, async () => {
  const w = phone();
  w.requestAnimationFrame = globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
  w.document.body.innerHTML = '<div class="page ps-page"><div class="page-content"></div></div>';
  const { innerScreen } = await import("../files/lib/sheet.js");
  const data = store({ mode: "list" });
  let backs = 0;
  innerScreen({ isOpen: () => data.mode === "form", onBack: () => { backs++; data.mode = "list"; } });
  data.mode = "form";
  await tick();
  w.location.hash = "#/stock/levels"; // a tab, with the form still open
  await tick();
  data.mode = "list"; // a late answer from the server on the old page
  data.mode = "form";
  await tick();
  assert.equal(w.history.state?.psForm, undefined); // no new step pushed for the dead page
  w.history.back(); // back to the page: its old form step is still there
  await tick();
  assert.equal(w.history.state?.psForm, 1);
  innerScreen({ isOpen: () => false, onBack() {} }); // the page is rebuilt
  await tick();
  assert.equal(w.history.state?.psForm, undefined); // the stale step was dropped
  assert.equal(backs, 0);
});

test("a sheet step left behind by a change of page is skipped by Back", { skip: !JSDOM && "jsdom not installed" }, async () => {
  const w = phone();
  const { openSheet } = await import("../files/lib/sheet.js");
  let closed = 0;
  openSheet({ title: () => "Scan", body: () => t.p({}, "hi"), onClose: () => closed++ });
  w.location.hash = "#/sales/new"; // a home-screen shortcut while the sheet is open
  await tick();
  assert.equal(closed, 1);
  w.history.back(); // back to the page: lands on the old sheet step, which is dropped at once
  await tick(80);
  assert.equal(w.location.hash, "#/stock");
  assert.equal(w.history.state?.psSheet, undefined);
});

test("Back on a confirm over a form closes only the confirm", { skip: !JSDOM && "jsdom not installed" }, async () => {
  const w = phone();
  w.requestAnimationFrame = globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
  w.document.body.innerHTML = '<div class="page ps-page"><div class="page-content"></div></div>';
  const { innerScreen } = await import("../files/lib/sheet.js");
  const data = store({ mode: "list" });
  innerScreen({ isOpen: () => data.mode === "form", onBack: () => { data.mode = "list"; } });
  data.mode = "form";
  await tick();
  // the admin's own confirm dialog, which closes itself on any history change
  const confirm = w.document.createElement("div");
  confirm.setAttribute("data-modal-state", "open");
  w.document.body.appendChild(confirm);
  w.addEventListener("popstate", () => confirm.setAttribute("data-modal-state", "close"), { once: true });
  w.history.back();
  await tick();
  assert.equal(confirm.getAttribute("data-modal-state"), "close");
  assert.equal(data.mode, "form");
  assert.equal(w.history.state?.psForm, 1); // Back again still closes the form
  w.history.back();
  await tick();
  assert.equal(data.mode, "list");
});
