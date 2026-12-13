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
