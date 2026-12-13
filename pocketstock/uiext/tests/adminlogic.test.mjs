import test from "node:test";
import assert from "node:assert/strict";
import { normalizePrefix, previewCode, parseIntIn, validateStaff, PRODUCT_DIGITS, VARIANT_DIGITS } from "../files/lib/adminlogic.js";

test("prefix normalisation", () => {
  assert.equal(normalizePrefix("ts-h 1"), "TSH1");
  assert.equal(normalizePrefix("abcdefghijklmno"), "ABCDEFGHIJ");
  assert.equal(normalizePrefix(""), "");
});
test("preview matches FormatProductCode", () => {
  assert.equal(previewCode("TSH", 3, 4), "TSH0003");
  assert.equal(previewCode("", 12, 2), "12");
  assert.equal(previewCode("A", 0, 3), "A001");
  assert.equal(previewCode("A", 12345, 3), "A12345");
});
test("parseIntIn", () => {
  assert.equal(parseIntIn("4", 1, 10), 4);
  assert.equal(parseIntIn("0", 1, 10), null);
  assert.equal(parseIntIn("11", 1, 10), null);
  assert.equal(parseIntIn("1.5", 0, 100), null);
  assert.equal(parseIntIn("", 0, 100), null);
});
test("validateStaff", () => {
  const ok = { isNew: true, name: "A", username: "a", password: "12345678", passwordConfirm: "12345678", roles: ["seller"], hub: "h1" };
  assert.equal(validateStaff(ok), "");
  assert.equal(validateStaff({ ...ok, username: " " }), "staff.err_username");
  assert.equal(validateStaff({ ...ok, name: "" }), "staff.err_name");
  assert.equal(validateStaff({ ...ok, roles: [] }), "staff.err_roles");
  assert.equal(validateStaff({ ...ok, password: "123" , passwordConfirm: "123"}), "staff.err_password");
  assert.equal(validateStaff({ ...ok, passwordConfirm: "x" }), "staff.err_password_match");
  assert.equal(validateStaff({ ...ok, hub: "" }), "err.hub_required");
  assert.equal(validateStaff({ ...ok, hub: "", roles: ["admin"] }), "");
  assert.equal(validateStaff({ ...ok, isNew: false, password: "", passwordConfirm: "" }), "");
  assert.equal(validateStaff({ ...ok, isNew: false, resetPassword: true, password: "", passwordConfirm: "" }), "staff.err_password");
});

test("digit ranges match codes.go (product 1-8, variant 1-4)", () => {
  assert.deepEqual(PRODUCT_DIGITS, [1, 8]);
  assert.deepEqual(VARIANT_DIGITS, [1, 4]);
  assert.equal(parseIntIn("8", ...PRODUCT_DIGITS), 8);
  assert.equal(parseIntIn("9", ...PRODUCT_DIGITS), null);
  assert.equal(parseIntIn("4", ...VARIANT_DIGITS), 4);
  assert.equal(parseIntIn("5", ...VARIANT_DIGITS), null);
  assert.equal(parseIntIn("0", ...VARIANT_DIGITS), null);
});
