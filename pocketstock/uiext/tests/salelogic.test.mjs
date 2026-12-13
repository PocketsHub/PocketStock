import test from "node:test";
import assert from "node:assert/strict";
import {
  validPhone, optionalPhone, receiptProblem, discountValue, MAX_RECEIPT_BYTES,
  needsDownscale, scaledSize, jpegName, DOWNSCALE_OVER_BYTES, DOWNSCALE_MAX_EDGE,
} from "../files/lib/salelogic.js";
import { parseMoney } from "../files/lib/money.js";

test("phone", () => {
  for (const ok of ["0612345678", "+212 600 000 000", "123456"]) assert.equal(validPhone(ok), true);
  for (const bad of ["", "  ", "06-12", "abc", "06.12", "123", "1+2", "++5", "+12345", "1".repeat(21)]) assert.equal(validPhone(bad), false);
});
test("optional phone", () => {
  for (const ok of ["", "  ", "0612345678", "+212 600 000 000"]) assert.equal(optionalPhone(ok), true);
  for (const bad of ["abc", "06-12", "123"]) assert.equal(optionalPhone(bad), false);
});
test("receipt", () => {
  assert.equal(receiptProblem(null), null);
  assert.equal(receiptProblem({ type: "image/png", size: 10 }), null);
  assert.equal(receiptProblem({ type: "application/pdf", size: 10 }), "type");
  assert.equal(receiptProblem({ type: "", size: 10 }), "type");
  for (const bad of ["image/gif", "image/svg+xml", "image/bmp"]) assert.equal(receiptProblem({ type: bad, size: 10 }), "type");
  for (const ok of ["image/heic", "image/webp", "image/jpeg"]) assert.equal(receiptProblem({ type: ok, size: 10 }), null);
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

test("downscale threshold", () => {
  assert.equal(DOWNSCALE_OVER_BYTES, 1.5 * 1024 * 1024);
  assert.equal(needsDownscale(null), false);
  assert.equal(needsDownscale({ size: DOWNSCALE_OVER_BYTES }), false);
  assert.equal(needsDownscale({ size: DOWNSCALE_OVER_BYTES + 1 }), true);
  assert.equal(needsDownscale({ size: 8 << 20 }), true);
});

test("scaled size keeps the ratio with the long edge at most 1600", () => {
  assert.equal(DOWNSCALE_MAX_EDGE, 1600);
  assert.deepEqual(scaledSize(4000, 3000), { width: 1600, height: 1200 }); // landscape
  assert.deepEqual(scaledSize(3000, 4000), { width: 1200, height: 1600 }); // portrait
  assert.deepEqual(scaledSize(8160, 6120), { width: 1600, height: 1200 }); // 50 MP
  assert.deepEqual(scaledSize(1600, 900), { width: 1600, height: 900 }); // exactly at the limit
  assert.deepEqual(scaledSize(800, 600), { width: 800, height: 600 }); // never upscaled
  assert.deepEqual(scaledSize(10000, 10), { width: 1600, height: 2 }); // rounding
  assert.deepEqual(scaledSize(100000, 1), { width: 1600, height: 1 }); // at least 1 px
  assert.deepEqual(scaledSize(2000, 1000, 500), { width: 500, height: 250 });
  for (const [w, h] of [[0, 10], [10, 0], [-1, 5], [NaN, 5], [Infinity, 5], [undefined, 5]]) assert.equal(scaledSize(w, h), null);
});

test("jpeg name", () => {
  assert.equal(jpegName("IMG_1234.HEIC"), "IMG_1234.jpg");
  assert.equal(jpegName("photo.final.png"), "photo.final.jpg");
  assert.equal(jpegName("noext"), "noext.jpg");
  assert.equal(jpegName(""), "receipt.jpg");
  assert.equal(jpegName(".png"), "receipt.jpg");
});
