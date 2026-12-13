import test from "node:test";
import assert from "node:assert/strict";
import { todayUTC, validDate, rangeError, reportQuery, summarizeStock, lowRows, normalizeReport } from "../files/lib/reportlogic.js";

test("todayUTC uses the UTC date", () => {
  assert.equal(todayUTC(new Date("2026-12-13T23:59:59Z")), "2026-12-13");
  assert.equal(todayUTC(new Date("2026-01-05T00:00:00Z")), "2026-01-05");
});
test("validDate / rangeError", () => {
  assert.ok(validDate("2026-02-28"));
  assert.ok(!validDate("2026-02-30"));
  assert.ok(!validDate(""));
  assert.equal(rangeError("2026-01-01", "2026-01-01"), null);
  assert.equal(rangeError("2026-01-02", "2026-01-01"), "range");
  assert.equal(rangeError("", "2026-01-01"), "invalid_date");
});
test("reportQuery", () => {
  assert.equal(reportQuery("2026-01-01", "2026-01-31", ""), "?from=2026-01-01&to=2026-01-31");
  assert.equal(reportQuery("2026-01-01", "2026-01-31", "h1"), "?from=2026-01-01&to=2026-01-31&hub=h1");
});
test("stock summary and low rows", () => {
  const rows = [{ quantity: 0 }, { quantity: 3 }, { quantity: 20 }, {}];
  assert.deepEqual(summarizeStock(rows), { variants: 4, units: 23, zero: 2, low: 1 });
  assert.deepEqual(lowRows(rows).map((r) => r.quantity || 0), [0, 0, 3]);
});
test("normalizeReport tolerates missing parts", () => {
  const r = normalizeReport({ totals: { count: 2, net: 500 } });
  assert.deepEqual(r.totals, { count: 2, gross: 0, discounts: 0, net: 500 });
  assert.deepEqual(r.byHub, []);
  assert.equal(normalizeReport(null).totals.count, 0);
});
