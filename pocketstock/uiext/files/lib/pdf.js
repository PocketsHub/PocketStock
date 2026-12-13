// A tiny PDF writer for label sheets: pages that each place images (the rendered labels).
// Pure (no DOM), so it runs under node in tests. Sizes are in millimetres.
//
// images: [{ width, height, data: Uint8Array, filter: "FlateDecode" | "DCTDecode" }]
//   FlateDecode data is zlib-compressed RGB, 8 bits per channel; DCTDecode data is a JPEG file.
// pages:  [{ w, h, items: [{ image: index, x, y, w, h }] }]  (x/y from the top-left corner)

const PT = 72 / 25.4; // points per millimetre
const num = (n) => {
  const s = (Math.round(n * 1000) / 1000).toFixed(3).replace(/\.?0+$/, "");
  return s === "-0" ? "0" : s;
};

export function buildPdf({ pages, images, title = "Labels" }) {
  const enc = new TextEncoder();
  const chunks = [];
  const offsets = [];
  let length = 0;
  const write = (part) => {
    const bytes = typeof part === "string" ? enc.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  // object numbers: 1 catalog, 2 pages, 3 info, then images, then each page + its content stream
  const imgBase = 4;
  const pageBase = imgBase + images.length;
  const total = pageBase + pages.length * 2;
  const obj = (n, body) => {
    offsets[n] = length;
    write(`${n} 0 obj\n`);
    for (const part of Array.isArray(body) ? body : [body]) write(part);
    write("\nendobj\n");
  };

  write("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const kids = pages.map((_, i) => `${pageBase + i * 2} 0 R`).join(" ");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  obj(3, `<< /Title (${pdfString(title)}) /Producer (PocketStock) >>`);
  images.forEach((im, i) => {
    obj(imgBase + i, [
      `<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /DeviceRGB ` +
        `/BitsPerComponent 8 /Filter /${im.filter} /Length ${im.data.length} >>\nstream\n`,
      im.data,
      "\nendstream",
    ]);
  });
  pages.forEach((pg, i) => {
    const used = [...new Set(pg.items.map((it) => it.image))];
    const xobjects = used.map((k) => `/Im${k} ${imgBase + k} 0 R`).join(" ");
    const ops = pg.items
      .map((it) => {
        const w = it.w * PT, h = it.h * PT;
        const x = it.x * PT, y = (pg.h - it.y - it.h) * PT;
        return `q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(y)} cm /Im${it.image} Do Q`;
      })
      .join("\n");
    const content = enc.encode(ops);
    obj(pageBase + i * 2, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(pg.w * PT)} ${num(pg.h * PT)}] ` +
      `/Resources << /XObject << ${xobjects} >> >> /Contents ${pageBase + i * 2 + 1} 0 R >>`);
    obj(pageBase + i * 2 + 1, [`<< /Length ${content.length} >>\nstream\n`, content, "\nendstream"]);
  });

  const xref = length;
  let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let n = 1; n < total; n++) table += String(offsets[n]).padStart(10, "0") + " 00000 n \n";
  write(table);
  write(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

// text for a PDF literal string: ASCII only, with ( ) \ escaped
function pdfString(s) {
  return String(s).replace(/[^\x20-\x7E]/g, "").replace(/[()\\]/g, (c) => "\\" + c).slice(0, 120);
}

// Where each label goes. labels: image index per printed label (copies already expanded).
// "roll": one page per label, the size of the label. "sheet": A4 pages filled left to right,
// top to bottom, with the same margin and gap as printing (lib/labels.js sheetLayout).
export function labelPages(labels, w, h, layout, sheet = { page: [210, 297], margin: 8, gap: 2 }) {
  if (layout !== "sheet") return labels.map((image) => ({ w, h, items: [{ image, x: 0, y: 0, w, h }] }));
  const [pw, ph] = sheet.page;
  const cols = Math.max(1, Math.floor((pw - 2 * sheet.margin + sheet.gap) / (w + sheet.gap)));
  const rows = Math.max(1, Math.floor((ph - 2 * sheet.margin + sheet.gap) / (h + sheet.gap)));
  const per = cols * rows;
  const pages = [];
  labels.forEach((image, i) => {
    if (i % per === 0) pages.push({ w: pw, h: ph, items: [] });
    const k = i % per;
    const c = k % cols, r = Math.floor(k / cols);
    pages[pages.length - 1].items.push({ image, x: sheet.margin + c * (w + sheet.gap), y: sheet.margin + r * (h + sheet.gap), w, h });
  });
  return pages;
}

// RGBA pixels (canvas ImageData.data) -> packed RGB, with transparency flattened onto white
export function rgbaToRgb(rgba) {
  const n = rgba.length / 4;
  const out = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3] / 255;
    for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.round(rgba[i * 4 + c] * a + 255 * (1 - a));
  }
  return out;
}
