import test from "node:test";
import assert from "node:assert/strict";
import { formatMoney, parseMoney, computeTotals } from "../files/lib/money.js";

const one = [{ variant: "a", quantity: 1 }];

test("money", () => {
  assert.equal(formatMoney(1250, "MAD"), "12.50 MAD");
  assert.equal(formatMoney(5, "MAD"), "0.05 MAD");
  assert.equal(formatMoney(99999), "999.99");
  assert.equal(formatMoney(596450, "MAD"), "5 964.50 MAD");
  assert.equal(formatMoney(-123456789), "-1 234 567.89");
  assert.equal(parseMoney("12.5"), 1250);
  assert.equal(parseMoney("12,50"), 1250);
  assert.equal(parseMoney("abc"), null);
  assert.equal(parseMoney("1.234"), null);
  assert.equal(parseMoney("-3"), null);
});

test("totals mirror server", () => {
  assert.deepEqual(computeTotals(one, { a: 999 }, "percent", 20, 20), { subtotal: 999, discount: 200, total: 799, error: null });
  assert.equal(computeTotals(one, { a: 999 }, "amount", 200, 20).error, "discount_too_high");
  assert.equal(computeTotals(one, { a: 999 }, "amount", 199, 20).error, null);
  assert.equal(computeTotals(one, { a: 999 }, "percent", 21, 20).error, "discount_too_high");
  assert.equal(computeTotals(one, { a: 999 }, "percent", 101, 200).error, "discount_too_high");
  assert.equal(computeTotals(one, { a: 999 }, "percent", 1.5, 20).error, "invalid_input");
  assert.equal(computeTotals(one, { a: 999 }, "none", 5, 20).error, "invalid_input");
  assert.equal(computeTotals(one, { a: 999 }, "percent", -1, 20).error, "invalid_input");
  assert.equal(computeTotals(one, { a: 999 }, "bogus", 0, 20).error, "invalid_input");
  assert.deepEqual(computeTotals(one, { a: 999 }, "none", 0, 20), { subtotal: 999, discount: 0, total: 999, error: null });
});
