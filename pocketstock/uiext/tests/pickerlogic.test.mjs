import test from "node:test";
import assert from "node:assert/strict";
import { variantLabel, searchFilter, parseQty, addRow, removeRow, rowsToLines, stockMap, available, parseChange } from "../files/lib/pickerlogic.js";

const v1 = { id: "v1", code: "TSH000101", name: "S", size: "", color: "red", expand: { product: { name: "Shirt" } } };
const v2 = { id: "v2", code: "TSH000102", name: "", size: "", color: "" };

test("label", () => {
  assert.equal(variantLabel(v1), "Shirt · S · red");
  assert.equal(variantLabel(v2), "");
});
test("search filter escapes and handles empty", () => {
  assert.equal(searchFilter("  "), null);
  assert.ok(searchFilter('a"b\\').includes('~ "ab"'));
  assert.ok(searchFilter("x").startsWith("active = true && product.active = true && ("));
});
test("parseQty", () => {
  assert.equal(parseQty("12"), 12);
  for (const bad of ["", "0", "-1", "1.5", "abc", "1e3"]) assert.equal(parseQty(bad), bad === "0" ? 0 : 0);
});
test("add merges duplicates, remove, lines", () => {
  let rows = addRow([], v1);
  rows = addRow(rows, v2, 3);
  rows = addRow(rows, v1, 2);
  assert.equal(rows.length, 2);
  assert.deepEqual(rowsToLines(rows), [{ variant: "v1", quantity: 3 }, { variant: "v2", quantity: 3 }]);
  assert.deepEqual(rowsToLines(removeRow(rows, "v1")), [{ variant: "v2", quantity: 3 }]);
  assert.equal(rowsToLines([]), null);
  assert.equal(rowsToLines([{ ...rows[0], quantity: 0 }]), null);
});
test("stock map", () => {
  const m = stockMap([{ variant: "v1", quantity: 4 }]);
  assert.equal(available(m, "v1"), 4);
  assert.equal(available(m, "zz"), 0);
});
test("parseChange", () => {
  assert.equal(parseChange("+5"), 5);
  assert.equal(parseChange("-3"), -3);
  assert.equal(parseChange("0"), 0);
  assert.equal(parseChange("1.5"), 0);
  assert.equal(parseChange(""), 0);
});

import { pricedLines, overStock, withinStock, subtotalOf, makeRow } from "../files/lib/pickerlogic.js";
test("priced lines keep unit price and merge", () => {
  const p1 = { ...v1, price: 10000 };
  let rows = addRow([], p1, 2);
  rows = addRow(rows, { ...v2, price: 550 }, 1);
  rows = addRow(rows, p1, 1);
  const priced = pricedLines(rows);
  assert.deepEqual(priced, [{ variant: "v1", quantity: 3, price: 10000, list: 10000 }, { variant: "v2", quantity: 1, price: 550, list: 550 }]);
  assert.equal(subtotalOf(priced), 30550);
  assert.deepEqual(pricedLines([]), []);
  assert.deepEqual(pricedLines([{ ...rows[0], quantity: 0 }]), []);
  assert.equal(makeRow(v2).price, 0);
});
test("cap to available", () => {
  const rows = addRow(addRow([], v1, 3), v2, 1);
  const map = { v1: 3, v2: 0 };
  assert.equal(overStock(rows[0], map), false);
  assert.equal(overStock(rows[1], map), true);
  assert.equal(withinStock(rows, map), false);
  assert.equal(withinStock(rows.slice(0, 1), map), true);
});
