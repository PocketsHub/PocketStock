import test from "node:test";
import assert from "node:assert/strict";
import en from "../files/i18n/en.js";
import ar from "../files/i18n/ar.js";
import { ERROR_CODES, tr, setLang, errorText } from "../files/lib/i18n.js";

test("dictionaries have identical keys", () => assert.deepEqual(Object.keys(en).sort(), Object.keys(ar).sort()));
test("every error code is translated", () => { for (const c of ERROR_CODES) assert.ok(en["err." + c] && ar["err." + c], c); });
test("tr interpolates and falls back", () => {
  setLang("en");
  assert.equal(tr("home.welcome", { name: "Sam" }), "Welcome, Sam");
  assert.equal(tr("no.such.key"), "no.such.key");
  setLang("ar");
  assert.ok(tr("home.welcome", { name: "Sam" }).includes("Sam"));
  assert.notEqual(tr("nav.stock"), en["nav.stock"]);
  setLang("en");
});
test("errorText", () => {
  setLang("en");
  assert.equal(errorText({ data: { code: "insufficient_stock", params: { variant: "V1", available: 5 } } }), "Not enough stock for V1: 5 available");
  assert.equal(errorText({ message: "boom" }), en["err.generic"]);
});
