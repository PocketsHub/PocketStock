import test from "node:test";
import assert from "node:assert/strict";
import { validPhone, receiptProblem, discountValue, MAX_RECEIPT_BYTES } from "../files/lib/salelogic.js";
import { parseMoney } from "../files/lib/money.js";

test("phone", () => {
  for (const ok of ["0612345678", "+212 612 345 678"]) assert.equal(validPhone(ok), true);
  for (const bad of ["", "  ", "06-12", "abc", "06.12"]) assert.equal(validPhone(bad), false);
});
test("receipt", () => {
  assert.equal(receiptProblem(null), null);
  assert.equal(receiptProblem({ type: "image/png", size: 10 }), null);
  assert.equal(receiptProblem({ type: "application/pdf", size: 10 }), "type");
  assert.equal(receiptProblem({ type: "", size: 10 }), "type");
  assert.equal(receiptProblem({ type: "image/jpeg", size: MAX_RECEIPT_BYTES + 1 }), "size");
  assert.equal(receiptProblem({ type: "image/jpeg", size: MAX_RECEIPT_BYTES }), null);
});
test("discount value", () => {
  assert.equal(discountValue("none", "5", parseMoney), 0);
  assert.equal(discountValue("percent", "", parseMoney), 0);
  assert.equal(discountValue("percent", "10", parseMoney), 10);
  assert.equal(discountValue("percent", "101", parseMoney), null);
  assert.equal(discountValue("percent", "1.5", parseMoney), null);
  assert.equal(discountValue("amount", "12.5", parseMoney), 1250);
  assert.equal(discountValue("amount", "x", parseMoney), null);
});
