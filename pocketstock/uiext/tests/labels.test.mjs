import test from "node:test";
import assert from "node:assert/strict";
import { normalizePrefs, DEFAULT_PREFS, labelSvg, effectiveFormat, sheetLayout, labelFileName, escapeXml } from "../files/lib/labels.js";
import { decodeLuminance } from "../files/lib/scanlogic.js";
import "../files/vendor/zxing.min.js";

const item = { code: "TSH000101", name: "T-shirt <basic>", variant: "Red · M", price: "120.00 MAD" };

test("normalizePrefs fills defaults and clamps values", () => {
  assert.deepEqual(normalizePrefs(null), { ...DEFAULT_PREFS });
  const p = normalizePrefs({ format: "bogus", size: "custom", width: 500, height: 3, copies: -4, barHeight: 5, color: "red", layout: "sheet", font: "xl", showPrice: false, customText: "x".repeat(60) });
  assert.equal(p.format, "code128");
  assert.equal(p.width, 120);
  assert.equal(p.height, 15);
  assert.equal(p.copies, 1);
  assert.equal(p.barHeight, 30);
  assert.equal(p.color, "#000000");
  assert.equal(p.layout, "sheet");
  assert.equal(p.font, "m");
  assert.equal(p.showPrice, false);
  assert.equal(p.showName, true);
  assert.equal(p.customText.length, 40);
  // a preset size wins over stored custom numbers
  assert.deepEqual([normalizePrefs({ size: "40x30", width: 99 }).width, normalizePrefs({ size: "40x30" }).height], [40, 30]);
});

test("effectiveFormat falls back when the code can't use the chosen format", () => {
  assert.equal(effectiveFormat(normalizePrefs({ format: "ean13" }), "TSH0001"), "code128");
  assert.equal(effectiveFormat(normalizePrefs({ format: "ean13" }), "400638133393"), "ean13");
  assert.equal(effectiveFormat(normalizePrefs({ format: "qr" }), "TSH0001"), "qr");
});

test("labelSvg: size, escaping and optional parts", () => {
  const svg = labelSvg(item, { size: "50x25" });
  assert.match(svg, /^<svg [^>]*width="50mm" height="25mm" viewBox="0 0 50 25"/);
  assert.ok(svg.includes("T-shirt &lt;basic&gt;"));
  assert.ok(svg.includes(">TSH000101<"));
  assert.ok(svg.includes(">120.00 MAD<"));
  const bare = labelSvg(item, { showName: false, showVariant: false, showPrice: false, showCode: false });
  assert.ok(!bare.includes("<text"));
  assert.ok(labelSvg(item, { format: "qr", color: "#112233" }).includes('fill="#112233"'));
  // long names get squeezed instead of overflowing
  assert.ok(labelSvg({ ...item, name: "A very long product name that cannot fit" }, { size: "38x25" }).includes("textLength="));
});

// rebuild the bars of a linear label from its first <path> and decode them
function decodeLinearLabel(svg) {
  const d = svg.match(/<path d="([^"]+)"/)[1];
  const runs = [...d.matchAll(/M([\d.]+) [\d.]+h([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const px = 20; // pixels per mm
  const x0 = runs[0][0], x1 = runs.at(-1)[0] + runs.at(-1)[1];
  const w = Math.ceil((x1 - x0 + 10) * px), h = 40;
  const lum = new Uint8ClampedArray(w * h).fill(255);
  for (const [x, rw] of runs) {
    const a = Math.round((x - x0 + 5) * px), b = Math.round((x - x0 + 5 + rw) * px);
    for (let y = 0; y < h; y++) for (let k = a; k < b; k++) lum[y * w + k] = 0;
  }
  return decodeLuminance(globalThis.ZXing, lum, w, h);
}

test("the label's barcode decodes back to the code", () => {
  for (const size of ["50x25", "38x25", "100x50"]) assert.equal(decodeLinearLabel(labelSvg(item, { size })), "TSH000101", size);
  assert.equal(decodeLinearLabel(labelSvg({ ...item, code: "400638133393" }, { format: "ean13" })), "4006381333931");
});

test("sheetLayout and file names", () => {
  assert.deepEqual(sheetLayout(50, 25), { cols: 3, rows: 10, perPage: 30 });
  assert.equal(sheetLayout(300, 400).perPage, 1);
  assert.equal(labelFileName("TSH/01", "svg"), "TSH_01-label.svg");
  assert.equal(labelFileName("", "png"), "label-label.png");
  assert.equal(escapeXml(`a&"'`), "a&amp;&quot;&#39;");
});
