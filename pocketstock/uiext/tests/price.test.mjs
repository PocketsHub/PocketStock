import test from "node:test";
import assert from "node:assert/strict";
import { computeTotals, parseMoney } from "../files/lib/money.js";
import { addRow, pricedLines, saleLines, typedPrice, MAX_PRICE } from "../files/lib/pickerlogic.js";
import { smoothPath } from "../files/lib/viewlogic.js";

test("typed prices", () => {
  assert.equal(typedPrice("230", 24900, parseMoney), 23000);
  assert.equal(typedPrice("230,5", 24900, parseMoney), 23050);
  assert.equal(typedPrice("  ", 24900, parseMoney), 24900); // emptied: the normal price again
  for (const bad of ["abc", "-5", "1.234"]) assert.equal(typedPrice(bad, 24900, parseMoney), null);
  assert.equal(typedPrice(String(MAX_PRICE), 24900, parseMoney), null);
});

test("only a changed price is sent", () => {
  let rows = addRow(addRow([], { id: "a", price: 1000 }), { id: "b", price: 500 });
  rows = rows.map((r) => (r.variant === "b" ? { ...r, price: 450 } : r));
  assert.deepEqual(saleLines(pricedLines(rows)), [{ variant: "a", quantity: 1 }, { variant: "b", quantity: 1, price: 450 }]);
});

test("a seller's lowered prices and the discount share the maximum (as on the server)", () => {
  const at = (price, type = "none", value = 0, list = { a: 1000 }) => computeTotals([{ variant: "a", quantity: 1 }], { a: price }, type, value, 20, list).error;
  assert.equal(at(1250), null);
  assert.equal(at(800), null);
  assert.equal(at(799), "price_too_low");
  assert.equal(at(850, "percent", 10), "price_too_low");
  assert.equal(at(999, "percent", 20, { a: 999 }), null); // rounding of an ordinary discount is allowed
  assert.equal(at(100, "none", 0, null), null); // administrators
});

test("chart lines are smooth and never leave the range of the values they connect", () => {
  assert.equal(smoothPath([]), "");
  assert.equal(smoothPath([[5, 5]]), "M5 5");
  const ys = [40, 90, 100, 10, 10, 60, 0];
  const d = smoothPath(ys.map((y, i) => [i * 10, y]));
  const segs = [...d.matchAll(/C([-\d. ]+)/g)].map((m) => m[1].trim().split(" ").map(Number));
  assert.equal(segs.length, ys.length - 1);
  segs.forEach(([, c1, , c2, x, y], i) => {
    const lo = Math.min(ys[i], ys[i + 1]), hi = Math.max(ys[i], ys[i + 1]);
    assert.ok(c1 >= lo && c1 <= hi && c2 >= lo && c2 <= hi, `segment ${i}`);
    assert.deepEqual([x, y], [(i + 1) * 10, ys[i + 1]]); // still passes through every value
  });
});
