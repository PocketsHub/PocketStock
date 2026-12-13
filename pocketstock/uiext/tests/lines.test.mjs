import test from "node:test";
import assert from "node:assert/strict";
import { mergeLines } from "../files/lib/lines.js";

test("lines merge", () => assert.deepEqual(mergeLines([{ variant: "a", quantity: 6 }, { variant: "a", quantity: 6 }]), [{ variant: "a", quantity: 12 }]));
test("lines keep order and drop invalid", () => {
  assert.deepEqual(mergeLines([{ variant: "b", quantity: 1 }, { variant: "a", quantity: 2 }, { variant: "b", quantity: 1 }]), [{ variant: "b", quantity: 2 }, { variant: "a", quantity: 2 }]);
  assert.equal(mergeLines([]), null);
  assert.equal(mergeLines([{ variant: "a", quantity: 0 }]), null);
  assert.equal(mergeLines([{ variant: "", quantity: 1 }]), null);
});
