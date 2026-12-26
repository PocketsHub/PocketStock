// Barcode label designer: live preview, options (format, size, texts, color, bar height), copies,
// print (label printer roll or A4 sheet) and download (PDF of the whole job, or one label as SVG / PNG). Options are remembered per device.
//
//   labelDesigner({ items, below }) -> element (items: store array of labelItem(), copies editable;
//                                      below: optional node shown under the preview)
//   openLabelDesigner(items, title) -> opens it in a sheet
import { tr } from "./i18n.js";
import { openSheet } from "./sheet.js";
import { SIZES, LIMITS, normalizePrefs, labelSvg, effectiveFormat, sheetLayout, labelFileName, printCount, copiesOf, MAX_PRINT } from "./labels.js";
import { formatsFor } from "./barcode.js";
import { buildPdf, labelPages, rgbaToRgb } from "./pdf.js";

const PREFS_KEY = "psLabelPrefs";

export function loadPrefs() {
  try {
    return normalizePrefs(JSON.parse(localStorage.getItem(PREFS_KEY) || "null"));
  } catch (_) {
    return normalizePrefs(null);
  }
}
function savePrefs(p) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(normalizePrefs(p))); } catch (_) { /* no storage */ }
}

const svgURL = (svg) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// SVG -> canvas at about 300 dpi (12 px per mm), on white
async function svgToCanvas(svg, wMm, hMm) {
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url; });
    const c = document.createElement("canvas");
    c.width = Math.round(wMm * 12);
    c.height = Math.round(hMm * 12);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function svgToPng(svg, wMm, hMm) {
  const c = await svgToCanvas(svg, wMm, hMm);
  return await new Promise((ok) => c.toBlob(ok, "image/png"));
}

// canvas -> PDF image: lossless (zlib-compressed RGB) where the browser can compress, else a fine JPEG
async function canvasToPdfImage(c) {
  const { width, height } = c;
  if (typeof CompressionStream === "function") {
    const rgb = rgbaToRgb(c.getContext("2d").getImageData(0, 0, width, height).data);
    const stream = new Blob([rgb]).stream().pipeThrough(new CompressionStream("deflate"));
    const data = new Uint8Array(await new Response(stream).arrayBuffer());
    return { width, height, data, filter: "FlateDecode" };
  }
  const jpg = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.95));
  return { width, height, data: new Uint8Array(await jpg.arrayBuffer()), filter: "DCTDecode" };
}

// every label of the job (copies included) in one PDF, laid out like printing
export async function labelsPdf(items, rawPrefs) {
  const p = normalizePrefs(rawPrefs);
  const images = [];
  const labels = [];
  for (const it of items) {
    const n = copiesOf(it);
    if (!n) continue;
    const idx = images.length;
    images.push(await canvasToPdfImage(await svgToCanvas(labelSvg(it, p), p.width, p.height)));
    for (let k = 0; k < n; k++) labels.push(idx);
  }
  if (!labels.length) return null;
  const pdf = buildPdf({ images, pages: labelPages(labels, p.width, p.height, p.layout), title: "PocketStock labels" });
  return new Blob([pdf], { type: "application/pdf" });
}

// Prints the labels through a print-only container (everything else is hidden by style.css).
export function printLabels(items, rawPrefs) {
  const p = normalizePrefs(rawPrefs);
  const svgs = [];
  for (const it of items) {
    const svg = labelSvg(it, p);
    for (let k = 0; k < copiesOf(it); k++) svgs.push(svg);
  }
  if (!svgs.length) return;
  document.getElementById("ps-print")?.remove();
  document.getElementById("ps-print-page")?.remove();
  const host = document.createElement("div");
  host.id = "ps-print";
  host.className = "ps-print-" + p.layout;
  const style = document.createElement("style");
  style.id = "ps-print-page";
  if (p.layout === "sheet") {
    const { cols } = sheetLayout(p.width, p.height);
    style.textContent = `@page { size: A4; margin: 8mm; } #ps-print { grid-template-columns: repeat(${cols}, ${p.width}mm); }`;
  } else {
    style.textContent = `@page { size: ${p.width}mm ${p.height}mm; margin: 0; }`;
  }
  // the SVG strings are built by labelSvg, which escapes every text it writes
  host.innerHTML = svgs.map((s) => `<div class="ps-print-label" style="width:${p.width}mm;height:${p.height}mm">${s}</div>`).join("");
  document.head.appendChild(style);
  document.body.appendChild(host);
  document.body.classList.add("ps-printing");
  const cleanup = () => {
    document.body.classList.remove("ps-printing");
    host.remove();
    style.remove();
  };
  window.addEventListener("afterprint", cleanup, { once: true });
  setTimeout(() => {
    window.print();
    // some mobile browsers return from print() before printing and never fire afterprint
    setTimeout(() => { if (document.body.classList.contains("ps-printing") && !matchMedia("print").matches) cleanup(); }, 60000);
  }, 60);
}

// items: an array, or a function returning the current array (when the caller replaces it)
export function labelDesigner({ items: itemsArg, showCopies = true, below = null }) {
  const list = () => (typeof itemsArg === "function" ? itemsArg() : itemsArg);
  const d = store({ prefs: loadPrefs(), current: 0, busy: false, pdfBusy: false });
  const setPref = (k, v) => {
    d.prefs = normalizePrefs({ ...d.prefs, [k]: v });
    savePrefs(d.prefs);
  };
  const cur = () => list()[Math.min(d.current, Math.max(0, list().length - 1))];
  const preview = () => (cur() ? labelSvg(cur(), d.prefs) : "");
  const usable = () => (cur() ? formatsFor(cur().code) : ["code128", "qr"]);
  const count = () => printCount(list());

  const seg = (key, options) =>
    t.div(
      { className: "ps-seg", role: "group" },
      options.map(([value, label, disabled]) =>
        t.button({
          type: "button",
          className: () => "ps-seg-btn" + (d.prefs[key] === value ? " active" : ""),
          "aria-pressed": () => String(d.prefs[key] === value),
          disabled: disabled || false,
          onclick: () => setPref(key, value),
        }, label),
      ),
    );
  const check = (key, label) =>
    t.label({ className: "ps-check" },
      t.input({ type: "checkbox", checked: () => d.prefs[key], onchange: (e) => setPref(key, e.target.checked) }),
      t.span({}, label));
  const opt = (label, ...children) => t.div({ className: "ps-opt" }, t.span({ className: "ps-opt-label" }, label), ...children);

  async function downloadSvg() {
    const it = cur();
    if (it) download(new Blob([labelSvg(it, d.prefs)], { type: "image/svg+xml" }), labelFileName(it.code, "svg"));
  }
  async function downloadPdf() {
    if (d.pdfBusy || !count().ok) return;
    d.pdfBusy = true;
    try {
      const items = list();
      const blob = await labelsPdf(items, d.prefs);
      if (blob) download(blob, items.length === 1 ? labelFileName(items[0].code, "pdf") : "labels.pdf");
    } catch (_) {
      app.toasts.error(tr("labels.err_pdf"));
    }
    d.pdfBusy = false;
  }
  async function downloadPng() {
    const it = cur();
    if (!it || d.busy) return;
    d.busy = true;
    try {
      const png = await svgToPng(labelSvg(it, d.prefs), d.prefs.width, d.prefs.height);
      if (png) download(png, labelFileName(it.code, "png"));
    } catch (_) {
      app.toasts.error(tr("labels.err_png"));
    }
    d.busy = false;
  }

  return t.div(
    { className: "ps-designer" },
    // preview
    t.div({ className: "ps-designer-main" },
    t.div(
      { className: "ps-designer-preview" },
      t.h2({ className: "ps-designer-title" }, () => tr("labels.preview")),
      t.div({ className: "ps-paper" },
        () => (cur()
          ? t.img({ className: "ps-label-img", alt: () => tr("labels.preview_alt", { code: cur().code }), src: () => svgURL(preview()), style: () => `aspect-ratio: ${d.prefs.width} / ${d.prefs.height}` })
          : t.p({ className: "txt-hint" }, () => tr("labels.empty")))),
      () => (cur() ? t.small({ className: "txt-hint ps-preview-meta" }, () => tr("labels.meta", { w: d.prefs.width, h: d.prefs.height, format: tr("labels.format_" + effectiveFormat(d.prefs, cur().code)) })) : ""),
      () => (list().length > 1
        ? t.div({ className: "ps-preview-nav" },
            t.button({ type: "button", className: "btn sm transparent circle", title: () => tr("labels.prev"), disabled: () => d.current <= 0, onclick: () => d.current-- }, t.i({ className: "ri-arrow-left-s-line", ariaHidden: true })),
            t.span({ className: "txt-hint" }, () => `${Math.min(d.current, list().length - 1) + 1} / ${list().length}`),
            t.button({ type: "button", className: "btn sm transparent circle", title: () => tr("labels.next"), disabled: () => d.current >= list().length - 1, onclick: () => d.current++ }, t.i({ className: "ri-arrow-right-s-line", ariaHidden: true })))
        : ""),
    ),
    below || ""),
    // options
    t.div(
      { className: "ps-designer-options" },
      t.h2({ className: "ps-designer-title" }, () => tr("labels.label")),
      opt(() => tr("labels.format"),
        () => seg("format", [
          ["code128", tr("labels.format_code128")],
          ["qr", tr("labels.format_qr")],
          ["ean13", tr("labels.format_ean13"), !usable().includes("ean13")],
        ]),
        () => (d.prefs.format === "ean13" && cur() && !usable().includes("ean13") ? t.small({ className: "txt-hint" }, () => tr("labels.ean_hint")) : "")),
      opt(() => tr("labels.size"),
        t.select(
          { "aria-label": () => tr("labels.size"), onchange: (e) => setPref("size", e.target.value) },
          () => [...Object.keys(SIZES).map((k) => t.option({ value: k, selected: () => d.prefs.size === k }, k.replace("x", " × ") + " mm")),
            t.option({ value: "custom", selected: () => d.prefs.size === "custom" }, tr("labels.custom"))]),
        () => (d.prefs.size === "custom"
          ? t.div({ className: "ps-size-inputs" },
              t.input({ type: "number", min: LIMITS.minW, max: LIMITS.maxW, inputMode: "numeric", "aria-label": () => tr("labels.width"), value: () => d.prefs.width, onchange: (e) => setPref("width", e.target.value) }),
              t.span({}, "×"),
              t.input({ type: "number", min: LIMITS.minH, max: LIMITS.maxH, inputMode: "numeric", "aria-label": () => tr("labels.height"), value: () => d.prefs.height, onchange: (e) => setPref("height", e.target.value) }),
              t.span({ className: "txt-hint" }, "mm"))
          : "")),
      opt(() => tr("labels.show"),
        t.div({ className: "ps-checks" },
          check("showName", () => tr("labels.show_name")),
          check("showVariant", () => tr("labels.show_variant")),
          check("showPrice", () => tr("labels.show_price")),
          check("showCode", () => tr("labels.show_code")))),
      opt(() => tr("labels.extra_text"),
        t.input({ type: "text", maxLength: 40, placeholder: () => tr("labels.extra_placeholder"), value: () => d.prefs.customText, oninput: (e) => setPref("customText", e.target.value) })),
      t.div({ className: "ps-opt-row" },
        opt(() => tr("labels.text_size"), seg("font", [["s", "S"], ["m", "M"], ["l", "L"]])),
        opt(() => tr("labels.color"), t.input({ type: "color", className: "ps-color", value: () => d.prefs.color, oninput: (e) => setPref("color", e.target.value) }))),
      opt(() => tr("labels.bar_height", { n: d.prefs.barHeight }),
        t.input({ type: "range", min: 30, max: 100, step: 5, value: () => d.prefs.barHeight, oninput: (e) => setPref("barHeight", e.target.value) })),
      opt(() => tr("labels.layout"),
        seg("layout", [["roll", tr("labels.layout_roll")], ["sheet", tr("labels.layout_sheet")]]),
        () => (d.prefs.layout === "sheet" ? t.small({ className: "txt-hint" }, () => tr("labels.sheet_hint", { n: sheetLayout(d.prefs.width, d.prefs.height).perPage })) : "")),
      // one item: its copies; several: the same number of copies of each
      () => (showCopies && list().length
        ? opt(() => tr(list().length === 1 ? "labels.copies" : "labels.copies_each"),
            t.input({ type: "number", min: 1, max: LIMITS.maxCopies, inputMode: "numeric", value: () => list()[0].copies, oninput: (e) => { for (const it of list()) it.copies = e.target.value; } }))
        : ""),
      () => (count().n > MAX_PRINT ? t.div({ className: "alert warning" }, () => tr("labels.too_many", { max: MAX_PRINT })) : ""),
      t.div(
        { className: "ps-designer-actions" },
        t.button({ type: "button", className: "btn expanded", disabled: () => !count().ok, onclick: () => printLabels(list(), d.prefs) },
          t.i({ className: "ri-printer-line", ariaHidden: true }), t.span({ className: "txt" }, () => (count().n > 1 ? tr("labels.print", { n: count().n }) : tr("labels.print_label")))),
        t.div({ className: "ps-designer-dl" },
          t.button({ type: "button", className: () => "btn secondary" + (d.pdfBusy ? " loading" : ""), disabled: () => !count().ok || d.pdfBusy, onclick: downloadPdf, title: () => tr("labels.pdf_hint") }, t.i({ className: "ri-file-pdf-2-line", ariaHidden: true }), t.span({ className: "txt" }, "PDF")),
          t.button({ type: "button", className: "btn secondary", disabled: () => !cur(), onclick: downloadSvg }, t.i({ className: "ri-download-2-line", ariaHidden: true }), t.span({ className: "txt" }, "SVG")),
          t.button({ type: "button", className: () => "btn secondary" + (d.busy ? " loading" : ""), disabled: () => !cur() || d.busy, onclick: downloadPng }, t.i({ className: "ri-image-line", ariaHidden: true }), t.span({ className: "txt" }, "PNG"))),
      ),
    ),
  );
}

// items: plain labelItem() objects
export function openLabelDesigner(items, title) {
  const list = store({ items: items.map((it) => ({ ...it, copies: it.copies ?? loadPrefs().copies })) });
  return openSheet({
    title: title || (() => tr("labels.title")),
    className: "ps-designer-sheet",
    body: () => labelDesigner({ items: list.items }),
  });
}
