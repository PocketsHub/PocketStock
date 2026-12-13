// Product label layout (pure, no DOM): label preferences and the label as an SVG string in millimetres.
import { encode, formatsFor } from "./barcode.js";

export const SIZES = {
  "50x25": [50, 25],
  "40x30": [40, 30],
  "38x25": [38, 25],
  "58x40": [58, 40],
  "70x40": [70, 40],
  "100x50": [100, 50],
};
export const FONT_SIZES = { s: 2.4, m: 3, l: 3.8 }; // mm
export const LIMITS = { minW: 20, maxW: 120, minH: 15, maxH: 120, maxCopies: 500 };

export const DEFAULT_PREFS = Object.freeze({
  format: "code128",
  size: "50x25",
  width: 50,
  height: 25,
  showName: true,
  showVariant: true,
  showPrice: true,
  showCode: true,
  customText: "",
  font: "m",
  barHeight: 90, // % of the space left for the barcode
  color: "#000000",
  copies: 1, // copies given to each newly added item
  layout: "roll", // roll: one label per printed page (label printers) | sheet: A4 grid
});

const clampInt = (v, min, max, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};

// Any stored/edited value -> complete, valid preferences.
export function normalizePrefs(raw) {
  const p = { ...DEFAULT_PREFS, ...(raw && typeof raw === "object" ? raw : {}) };
  const out = { ...DEFAULT_PREFS };
  out.format = ["code128", "qr", "ean13"].includes(p.format) ? p.format : DEFAULT_PREFS.format;
  out.size = p.size === "custom" || SIZES[p.size] ? p.size : DEFAULT_PREFS.size;
  if (out.size === "custom") {
    out.width = clampInt(p.width, LIMITS.minW, LIMITS.maxW, DEFAULT_PREFS.width);
    out.height = clampInt(p.height, LIMITS.minH, LIMITS.maxH, DEFAULT_PREFS.height);
  } else {
    [out.width, out.height] = SIZES[out.size];
  }
  for (const k of ["showName", "showVariant", "showPrice", "showCode"]) out[k] = p[k] !== false;
  out.customText = String(p.customText ?? "").slice(0, 40);
  out.font = FONT_SIZES[p.font] ? p.font : DEFAULT_PREFS.font;
  out.barHeight = clampInt(p.barHeight, 30, 100, DEFAULT_PREFS.barHeight);
  out.color = /^#[0-9a-fA-F]{6}$/.test(String(p.color)) ? String(p.color).toLowerCase() : DEFAULT_PREFS.color;
  out.copies = clampInt(p.copies, 1, LIMITS.maxCopies, 1);
  out.layout = p.layout === "sheet" ? "sheet" : "roll";
  return out;
}

// The format actually used for a code: the preferred one when the code fits it, else Code 128 (else QR).
export function effectiveFormat(prefs, code) {
  const ok = formatsFor(code);
  if (ok.includes(prefs.format)) return prefs.format;
  return ok[0] || "qr";
}

export function escapeXml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const r2 = (n) => Math.round(n * 1000) / 1000;

// A text line that never overflows: estimated width above the room -> squeezed with textLength.
function textLine(text, x, y, size, room, { anchor = "middle", bold = false, color }) {
  const s = String(text ?? "");
  if (!s) return "";
  const est = s.length * size * 0.56;
  const fit = est > room ? ` textLength="${r2(room)}" lengthAdjust="spacingAndGlyphs"` : "";
  return `<text x="${r2(x)}" y="${r2(y)}" font-size="${r2(size)}" text-anchor="${anchor}"${bold ? ' font-weight="700"' : ""} fill="${color}"${fit}>${escapeXml(s)}</text>`;
}

// bars -> one path ("M x y h w v h h -w z" per run of bars)
function barsPath(modules, x0, y0, moduleW, h) {
  let d = "";
  let k = 0;
  while (k < modules.length) {
    if (!modules[k]) { k++; continue; }
    let n = 0;
    while (modules[k + n]) n++;
    d += `M${r2(x0 + k * moduleW)} ${r2(y0)}h${r2(n * moduleW)}v${r2(h)}h${r2(-n * moduleW)}z`;
    k += n;
  }
  return d;
}

function qrPath(enc, x0, y0, cell) {
  let d = "";
  for (let r = 0; r < enc.size; r++) {
    for (let c = 0; c < enc.size; c++) {
      if (enc.dark(r, c)) d += `M${r2(x0 + c * cell)} ${r2(y0 + r * cell)}h${r2(cell)}v${r2(cell)}h${r2(-cell)}z`;
    }
  }
  return d;
}

// item: { code, name, variant, price } (price already formatted). Returns a standalone SVG string.
export function labelSvg(item, rawPrefs) {
  const p = normalizePrefs(rawPrefs);
  const W = p.width, H = p.height, pad = Math.max(1.5, Math.min(W, H) * 0.06);
  const fs = FONT_SIZES[p.font];
  const color = p.color;
  const code = String(item.code || "");
  const format = effectiveFormat(p, code);
  const enc = encode(format, code);
  const top = [];
  if (p.showName && item.name) top.push({ text: item.name, bold: true, size: fs });
  if (p.showVariant && item.variant) top.push({ text: item.variant, size: fs * 0.9 });
  if (p.customText) top.push({ text: p.customText, size: fs * 0.85 });
  const price = p.showPrice && item.price ? { text: item.price, bold: true, size: fs * 1.3 } : null;
  const gap = fs * 0.35;
  let body = "";

  if (enc.kind === "matrix") {
    // QR on the start side, texts beside it
    const side = Math.min(H - 2 * pad, (W - 2 * pad) * (top.length || price ? 0.55 : 1));
    const quiet = side * 0.06;
    const cell = (side - 2 * quiet) / enc.size;
    const qx = pad, qy = (H - side) / 2;
    body += `<path d="${qrPath(enc, qx + quiet, qy + quiet, cell)}" fill="${color}" shape-rendering="crispEdges"/>`;
    const tx = qx + side + gap;
    const room = W - pad - tx;
    if (room > fs) {
      const lines = [...top];
      if (p.showCode) lines.push({ text: enc.text, size: fs * 0.85, mono: true });
      if (price) lines.push(price);
      let y = pad;
      for (const l of lines) {
        y += l.size;
        if (y > H - pad + 0.01) break;
        body += textLine(l.text, tx, y, l.size, room, { anchor: "start", bold: l.bold, color });
        y += gap;
      }
    }
  } else {
    const room = W - 2 * pad;
    let y = pad;
    for (const l of top) {
      y += l.size;
      body += textLine(l.text, W / 2, y, l.size, room, { bold: l.bold, color });
      y += gap;
    }
    let bottom = H - pad;
    let priceY = null;
    if (price) {
      priceY = bottom;
      bottom -= price.size + gap;
    }
    let codeY = null;
    const codeSize = fs * 0.85;
    if (p.showCode) {
      codeY = bottom;
      bottom -= codeSize + gap * 0.5;
    }
    const free = Math.max(2, bottom - y);
    const barH = Math.max(2, free * (p.barHeight / 100));
    const barY = y + (free - barH) / 2;
    const quiet = 10;
    const moduleW = room / (enc.modules.length + 2 * quiet);
    body += `<path d="${barsPath(enc.modules, pad + quiet * moduleW, barY, moduleW, barH)}" fill="${color}" shape-rendering="crispEdges"/>`;
    if (codeY !== null) body += textLine(enc.text, W / 2, Math.min(codeY, barY + barH + codeSize + gap * 0.5), codeSize, room, { color });
    if (priceY !== null) body += textLine(price.text, W / 2, priceY, price.size, room, { bold: true, color });
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" font-family="Arial, Helvetica, sans-serif">`
    + `<rect width="${W}" height="${H}" fill="#fff"/>${body}</svg>`;
}

// A4 grid for sheet printing: how many labels fit (8 mm margins, 2 mm gaps).
export function sheetLayout(w, h, page = [210, 297], margin = 8, gapMm = 2) {
  const cols = Math.max(1, Math.floor((page[0] - 2 * margin + gapMm) / (w + gapMm)));
  const rows = Math.max(1, Math.floor((page[1] - 2 * margin + gapMm) / (h + gapMm)));
  return { cols, rows, perPage: cols * rows };
}

// Safe file name for downloads: "TSH000101-label.svg"
export function labelFileName(code, ext) {
  const base = String(code || "label").replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 40) || "label";
  return `${base}-label.${ext}`;
}

// variant record (+ its product) -> label item. priceText is the formatted price.
export function labelItem(variant, product, priceText) {
  const p = product || variant?.expand?.product || {};
  return {
    id: variant.id,
    code: variant.code || "",
    name: p.name || "",
    variant: [variant.name, variant.size, variant.color].filter(Boolean).join(" · "),
    price: priceText || "",
    copies: 1,
  };
}

// Total labels to print, and whether it is within the cap (a browser can't print thousands at once).
export const MAX_PRINT = 1000;
export function printCount(items) {
  const n = items.reduce((sum, it) => sum + copiesOf(it), 0);
  return { n, ok: n > 0 && n <= MAX_PRINT };
}

export function copiesOf(item) {
  return clampInt(item?.copies, 0, LIMITS.maxCopies, 0);
}
