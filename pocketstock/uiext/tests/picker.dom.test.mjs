// Line picker in a simulated browser (jsdom + the dashboard's shablon build). Skipped when jsdom
// isn't installed: `npm i --no-save jsdom` (or set NODE_PATH to a folder that has it) to run it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

let JSDOM = null;
try { ({ JSDOM } = await import("jsdom")); } catch (_) { /* skipped below */ }

const root = new URL("../../../", import.meta.url).pathname;
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test("scanning an item twice keeps its +/-, typed quantity and remove working", { skip: !JSDOM && "jsdom not installed" }, async () => {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/_/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.eval(fs.readFileSync(root + "ui/public/libs/shablon/shablon.iife.js", "utf8"));
  for (const k of ["t", "store", "watch"]) globalThis[k] = w[k];
  for (const k of ["document", "HTMLElement", "Node", "MutationObserver", "Event", "navigator", "localStorage"]) {
    Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
  }
  const V = { id: "v1", code: "TSH000101", size: "M", color: "Red", price: 1000, active: true, expand: { product: { name: "Tee", code: "TSH" } } };
  globalThis.app = {
    store: {}, toasts: { error() {}, success() {} },
    pb: { collection: (name) => ({
      getFullList: async () => (name === "stock" ? [{ variant: "v1", quantity: 9 }] : []),
      getList: async () => ({ items: [V] }),
    }) },
  };
  const { linePicker } = await import("../files/lib/linePicker.js");
  let last = null;
  const el = linePicker({ hubId: "h1", onChange: (l) => (last = l), withPrice: true, capToAvailable: true });
  w.document.body.appendChild(el);
  async function pick() {
    const input = el.querySelector(".ps-search-row input");
    input.value = "TSH";
    input.dispatchEvent(new w.Event("input"));
    await tick(400);
    el.querySelector(".ps-result").click();
    await tick();
  }
  const qty = () => el.querySelector(".ps-qty").value;
  await tick();
  await pick();
  await pick(); // the same item again
  assert.equal(el.querySelectorAll(".ps-line").length, 1);
  assert.equal(qty(), "2");
  assert.deepEqual(last, [{ variant: "v1", quantity: 2 }]);
  const [minus, plus] = el.querySelectorAll(".ps-stepper button");
  plus.click();
  await tick();
  assert.equal(qty(), "3");
  assert.deepEqual(last, [{ variant: "v1", quantity: 3 }]);
  minus.click();
  minus.click();
  await tick();
  assert.equal(qty(), "1");
  const box = el.querySelector(".ps-qty");
  box.value = "5";
  box.dispatchEvent(new w.Event("input"));
  await tick();
  assert.deepEqual(last, [{ variant: "v1", quantity: 5 }]);
  el.querySelector(".ps-line > .btn.danger").click();
  await tick();
  assert.equal(el.querySelectorAll(".ps-line").length, 0);
  assert.deepEqual(last, []);
  dom.window.close();
});

test("stock that can't be loaded is unknown, not 0, and is asked for again", { skip: !JSDOM && "jsdom not installed" }, async () => {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/_/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.eval(fs.readFileSync(root + "ui/public/libs/shablon/shablon.iife.js", "utf8"));
  for (const k of ["t", "store", "watch", "document", "HTMLElement", "Node", "MutationObserver", "Event", "navigator", "localStorage"]) {
    Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
  }
  let calls = 0;
  globalThis.app = {
    store: {}, toasts: { error() {}, success() {} },
    pb: { collection: () => ({ getFullList: async () => { if (++calls === 1) throw new Error("no network"); return [{ variant: "v1", quantity: 2 }]; } }) },
  };
  const { linePicker } = await import("../files/lib/linePicker.js");
  let last = null;
  const el = linePicker({ hubId: "h1", onChange: (l) => (last = l), withPrice: true, capToAvailable: true });
  w.document.body.appendChild(el);
  await tick();
  el.add({ id: "v1", code: "TSH000101", price: 1000, expand: { product: { name: "Tee" } } });
  el.add({ id: "v1", code: "TSH000101", price: 1000, expand: { product: { name: "Tee" } } });
  el.add({ id: "v1", code: "TSH000101", price: 1000, expand: { product: { name: "Tee" } } });
  await tick();
  assert.deepEqual(last, [{ variant: "v1", quantity: 3 }], "can be saved while the stock is unknown");
  assert.ok(!el.querySelector(".ps-qty.invalid"));
  assert.ok(el.querySelector(".ps-line-main").textContent.includes("–"));
  await tick(1700);
  assert.equal(calls, 2);
  assert.deepEqual(last, [], "3 of 2 in stock, once the number is known");
  assert.ok(el.querySelector(".ps-qty.invalid"));
  dom.window.close();
});
