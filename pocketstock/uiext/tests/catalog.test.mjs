import test from "node:test";
import assert from "node:assert/strict";
import { newId, priceRange } from "../files/lib/catalog.js";

test("newId is a valid PocketBase id", () => {
  for (let i = 0; i < 50; i++) assert.match(newId(), /^[a-z0-9]{15}$/);
  assert.notEqual(newId(), newId());
});
test("priceRange", () => {
  assert.equal(priceRange([]), null);
  assert.deepEqual(priceRange([{ price: 5000 }, { price: 3000 }]), { min: 3000, max: 5000 });
});

import { singleRows } from "../files/lib/catalog.js";
test("singleRows picks the first active row, else the first row", () => {
  const a = { key: "a", active: false }, b = { key: "b", active: true }, c = { key: "c", active: true };
  assert.deepEqual(singleRows([a, b, c]), [b]);
  assert.deepEqual(singleRows([a]), [a]);
  assert.deepEqual(singleRows([]), []);
});
