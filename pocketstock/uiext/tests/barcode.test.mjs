import test from "node:test";
import assert from "node:assert/strict";
import { code128, code128Values, ean13, eanCheckDigit, normalizeEan13, qr, formatsFor, encode } from "../files/lib/barcode.js";
import { decodeLuminance, toLuminance, pickFormats, cleanScan, codeFilter, dedupe } from "../files/lib/scanlogic.js";
import "../files/vendor/zxing.min.js";

const ZX = globalThis.ZXing;

// draw an encoded symbol as a luminance image (white = 255) and decode it with zxing
function render(enc, scale = 3) {
  if (enc.kind === "matrix") {
    const q = 4, n = (enc.size + 2 * q) * scale;
    const lum = new Uint8ClampedArray(n * n).fill(255);
    for (let r = 0; r < enc.size; r++) for (let c = 0; c < enc.size; c++) {
      if (!enc.dark(r, c)) continue;
      for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) lum[((r + q) * scale + y) * n + (c + q) * scale + x] = 0;
    }
    return { lum, w: n, h: n };
  }
  const q = 12, w = (enc.modules.length + 2 * q) * scale, h = 60;
  const lum = new Uint8ClampedArray(w * h).fill(255);
  enc.modules.forEach((bar, i) => {
    if (!bar) return;
    for (let y = 0; y < h; y++) for (let x = 0; x < scale; x++) lum[y * w + (i + q) * scale + x] = 0;
  });
  return { lum, w, h };
}
const roundTrip = (format, text) => {
  const img = render(encode(format, text));
  return decodeLuminance(ZX, img.lum, img.w, img.h);
};

test("code128 values: set B with a switch to C for long digit runs", () => {
  // "TSH" in B, then "000101" in C
  const v = code128Values("TSH000101");
  assert.equal(v[0], 104);
  assert.deepEqual(v.slice(1, 4), [52, 51, 40]);
  assert.equal(v[4], 99);
  assert.deepEqual(v.slice(5, 8), [0, 1, 1]);
  assert.equal(v[v.length - 1], 106);
  // all digits, even length: start C
  assert.equal(code128Values("000101")[0], 105);
  // odd digit run inside text: first digit in B
  const odd = code128Values("A12345");
  assert.deepEqual(odd.slice(0, 4), [104, 33, 17, 99]);
});

test("code128 symbol length and edges", () => {
  const m = code128("AB");
  // start(11) + 2 chars(22) + check(11) + stop(13)
  assert.equal(m.length, 57);
  assert.equal(m[0], true);
  assert.equal(m[m.length - 1], true);
  assert.throws(() => code128(""), { code: "unsupported_text" });
  assert.throws(() => code128("é"), { code: "unsupported_text" });
});

test("code128 round trips through a real decoder", () => {
  for (const s of ["TSH000101", "0001", "000101", "A12345", "1", "PS-12 x", "ABC1234567", "99"]) {
    assert.equal(roundTrip("code128", s), s, s);
  }
});

test("ean13 check digits and round trip", () => {
  assert.equal(eanCheckDigit("400638133393"), "1");
  assert.equal(normalizeEan13("400638133393"), "4006381333931");
  assert.equal(normalizeEan13("4006381333931"), "4006381333931");
  assert.equal(normalizeEan13("4006381333932"), null);
  assert.equal(normalizeEan13("TSH0001"), null);
  assert.equal(ean13("400638133393").modules.length, 95);
  assert.equal(roundTrip("ean13", "400638133393"), "4006381333931");
  assert.equal(roundTrip("ean13", "590123412345"), "5901234123457");
});

test("qr round trip", () => {
  assert.ok(qr("TSH000101").size >= 21);
  assert.equal(roundTrip("qr", "TSH000101"), "TSH000101");
});

test("formatsFor", () => {
  assert.deepEqual(formatsFor("TSH0001"), ["code128", "qr"]);
  assert.deepEqual(formatsFor("400638133393"), ["code128", "qr", "ean13"]);
  assert.deepEqual(formatsFor(""), []);
});

test("scan helpers", () => {
  assert.deepEqual(pickFormats(["qr_code", "code_128", "aztec"]), ["code_128", "qr_code"]);
  assert.deepEqual(pickFormats(undefined), []);
  assert.equal(cleanScan("  TSH0001\r\n"), "TSH0001");
  assert.equal(codeFilter("code", ' T"S\\H '), 'code = "TSH"');
  assert.equal(codeFilter("code", "  "), null);
  let r = dedupe(null, "A", 0);
  assert.equal(r.accept, true);
  r = dedupe(r.state, "A", 500);
  assert.equal(r.accept, false);
  r = dedupe(r.state, "B", 600);
  assert.equal(r.accept, true);
  r = dedupe(r.state, "B", 3000);
  assert.equal(r.accept, true);
  const lum = toLuminance(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]), 2, 1);
  assert.deepEqual([...lum], [255, 0]);
  assert.equal(decodeLuminance(ZX, new Uint8ClampedArray(100 * 100).fill(255), 100, 100), "");
});
