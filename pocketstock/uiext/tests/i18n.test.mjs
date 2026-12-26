import test from "node:test";
import assert from "node:assert/strict";
import en from "../files/i18n/en.js";
import ar from "../files/i18n/ar.js";
import { ERROR_CODES, tr, trn, setLang, errorText, fieldError, fieldLabel } from "../files/lib/i18n.js";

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

// shape of a PocketBase SDK ClientResponseError for a failed record create/update
const pbFieldErr = (data) => ({ status: 400, response: { status: 400, message: "Failed to create record.", data } });

test("errorText: unique field errors", () => {
  setLang("en");
  assert.equal(errorText(pbFieldErr({ username: { code: "validation_not_unique", message: "Value must be unique." } })), "This username is already in use");
  assert.equal(errorText(pbFieldErr({ name: { code: "validation_not_unique", message: "x" } })), "This name is already in use");
  assert.equal(errorText(pbFieldErr({ code: { code: "validation_not_unique", message: "x" } })), "This code is already in use");
  // no translated label: the raw field name
  assert.equal(errorText(pbFieldErr({ nickname: { code: "validation_not_unique", message: "x" } })), "This nickname is already in use");
  setLang("ar");
  assert.equal(errorText(pbFieldErr({ username: { code: "validation_not_unique", message: "x" } })), ar["err.duplicate"].replace("{field}", ar["field.username"]));
  setLang("en");
});

test("errorText: other field errors", () => {
  setLang("en");
  assert.equal(errorText(pbFieldErr({ email: { code: "validation_is_email", message: "x" } })), "The email is invalid");
  assert.equal(errorText(pbFieldErr({ size: { code: "validation_length_out_of_range", message: "x" } })), "The size is invalid");
  setLang("ar");
  assert.equal(errorText(pbFieldErr({ name: { code: "validation_required", message: "x" } })), ar["err.invalid_field"].replace("{field}", ar["field.name"]));
  setLang("en");
});

test("errorText: the stock error code wins over field errors", () => {
  setLang("en");
  assert.equal(errorText({ response: { data: { code: "staff_in_use", params: null } } }), en["err.staff_in_use"]);
  assert.equal(errorText({ response: { data: { code: "hub_in_use", params: {} } } }), en["err.hub_in_use"]);
  // an empty data object or junk stays generic
  assert.equal(errorText(pbFieldErr({})), en["err.generic"]);
  assert.equal(errorText(pbFieldErr({ x: "y" })), en["err.generic"]);
  assert.equal(errorText(null), en["err.generic"]);
});

test("fieldError / fieldLabel helpers", () => {
  setLang("en");
  assert.equal(fieldError(null), null);
  assert.deepEqual(fieldError({ a: 1, username: { code: "c" } }), { field: "username", code: "c" });
  assert.equal(fieldLabel("username"), "username");
  assert.equal(fieldLabel("other"), "other");
});

test("staff_in_use tells the admin to deactivate instead", () => {
  assert.match(en["err.staff_in_use"], /[Dd]eactivate/);
  assert.match(ar["err.staff_in_use"], /تعطيل/);
});
test("texts with a count pick the right form", () => {
  setLang("en");
  assert.equal(trn("common.units", 1), "1 unit");
  assert.equal(trn("common.units", 3), "3 units");
  setLang("ar");
  const forms = ar["common.units"].split("|");
  assert.equal(forms.length, 4);
  for (const [n, i] of [[1, 0], [2, 1], [3, 2], [10, 2], [11, 3], [103, 2], [0, 3]]) assert.equal(trn("common.units", n), forms[i].replaceAll("{n}", String(n)), String(n));
  setLang("en");
});
test("texts with a count have 2 English forms and 4 Arabic ones", () => {
  for (const k of Object.keys(en)) {
    if (!en[k].includes("|")) continue;
    assert.equal(en[k].split("|").length, 2, k);
    assert.equal(ar[k].split("|").length, 4, k);
  }
});
