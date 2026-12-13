import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPdf, labelPages, rgbaToRgb } from "../files/lib/pdf.js";
import { encode } from "../files/lib/barcode.js";
import { decodeLuminance } from "../files/lib/scanlogic.js";
import "../files/vendor/zxing.min.js";

const ZX = globalThis.ZXing;
const has = (cmd) => { try { execFileSync("which", [cmd], { stdio: "ignore" }); return true; } catch (_) { return false; } };

// a Code 128 symbol as a deflated RGB image (what the designer gets from its canvas)
function barcodeImage(text, scale = 4, h = 80) {
  const enc = encode("code128", text);
  const q = 12, w = (enc.modules.length + 2 * q) * scale;
  const rgb = new Uint8Array(w * h * 3).fill(255);
  enc.modules.forEach((bar, i) => {
    if (!bar) return;
    for (let y = 0; y < h; y++) for (let x = 0; x < scale; x++) rgb.fill(0, (y * w + (i + q) * scale + x) * 3, (y * w + (i + q) * scale + x) * 3 + 3);
  });
  return { width: w, height: h, data: new Uint8Array(deflateSync(rgb)), filter: "FlateDecode" };
}

test("roll layout: one label-sized page per label", () => {
  const pages = labelPages([0, 0, 1], 50, 25, "roll");
  assert.equal(pages.length, 3);
  assert.deepEqual(pages[2], { w: 50, h: 25, items: [{ image: 1, x: 0, y: 0, w: 50, h: 25 }] });
});

test("sheet layout: A4 pages filled row by row", () => {
  // 50x25 on A4 with 8 mm margins and 2 mm gaps: 3 columns, 10 rows
  const pages = labelPages(Array(31).fill(0), 50, 25, "sheet");
  assert.equal(pages.length, 2);
  assert.equal(pages[0].items.length, 30);
  assert.equal(pages[1].items.length, 1);
  assert.deepEqual([pages[0].w, pages[0].h], [210, 297]);
  assert.deepEqual(pages[0].items[1], { image: 0, x: 60, y: 8, w: 50, h: 25 });
  assert.deepEqual(pages[0].items[3], { image: 0, x: 8, y: 35, w: 50, h: 25 });
  for (const it of pages[0].items) assert.ok(it.x + it.w <= 210 - 8 + 1e-9 && it.y + it.h <= 297 - 8 + 1e-9);
});

test("rgba to rgb flattens on white", () => {
  assert.deepEqual([...rgbaToRgb(new Uint8ClampedArray([0, 0, 0, 255, 10, 20, 30, 0, 0, 0, 0, 128]))], [0, 0, 0, 255, 255, 255, 127, 127, 127]);
});

test("pdf structure: xref offsets point at their objects", () => {
  const pdf = buildPdf({ images: [barcodeImage("A1")], pages: labelPages([0, 0], 50, 25, "roll") });
  const text = Buffer.from(pdf).toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.ok(text.trimEnd().endsWith("%%EOF"));
  const startxref = Number(/startxref\n(\d+)/.exec(text)[1]);
  assert.ok(text.slice(startxref).startsWith("xref"));
  const lines = text.slice(startxref).split("\n");
  const count = Number(lines[1].split(" ")[1]);
  for (let n = 1; n < count; n++) {
    const off = Number(lines[2 + n].slice(0, 10));
    assert.ok(text.slice(off).startsWith(`${n} 0 obj`), "object " + n);
  }
  assert.match(text, /\/Count 2/);
  assert.match(text, /\/MediaBox \[0 0 141\.732 70\.866\]/);
});

test("pdf opens and its barcode still scans", { skip: !(has("pdfinfo") && has("pdftoppm")) && "poppler not installed" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "pspdf-"));
  try {
    const file = join(dir, "labels.pdf");
    writeFileSync(file, buildPdf({ images: [barcodeImage("TSH000101")], pages: labelPages([0, 0, 0, 0], 60, 30, "sheet") }));
    const info = execFileSync("pdfinfo", [file]).toString();
    assert.match(info, /Pages:\s+1/);
    assert.match(info, /Page size:\s+595\.27[0-9]* x 841\.8[0-9]* pts \(A4\)/);
    execFileSync("pdftoppm", ["-r", "200", "-gray", file, join(dir, "p")]);
    const pgm = readFileSync(join(dir, readdirSync(dir).find((f) => f.startsWith("p"))));
    // binary PGM: "P5\n<w> <h>\n255\n" then pixels
    const m = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(pgm.subarray(0, 40).toString("latin1"));
    const w = Number(m[1]), h = Number(m[2]);
    const lum = new Uint8ClampedArray(pgm.subarray(m[0].length));
    // first label: top-left corner of the sheet (8 mm margin, 60 x 30 mm) at 200 dpi
    const px = (mm) => Math.round((mm / 25.4) * 200);
    const x0 = px(8), y0 = px(8), cw = px(60), ch = px(30);
    const crop = new Uint8ClampedArray(cw * ch);
    for (let y = 0; y < ch; y++) crop.set(lum.subarray((y0 + y) * w + x0, (y0 + y) * w + x0 + cw), y * cw);
    assert.ok(h > y0 + ch);
    assert.equal(decodeLuminance(ZX, crop, cw, ch), "TSH000101");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
