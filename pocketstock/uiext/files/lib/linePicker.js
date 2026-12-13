// Reusable line picker: search variants by code/name, add quantity rows, show available stock at a hub.
//
//   const picker = linePicker({ hubId, onChange });  // hubId: string | () => string (initial value)
//   picker.setHub(id)   // change the hub whose stock is shown (reloads availability)
//   picker.refresh()    // reload availability (call after a successful action)
//   picker.reset()      // clear all rows
//   picker.lines()      // current merged [{variant, quantity}] ([] when empty or any row invalid)
//   picker.priced()     // with withPrice: merged [{variant, quantity, price}] ([] when empty/invalid)
// Options: withPrice (rows keep the unit price; priced() available), capToAvailable (a quantity above the
// available stock marks the row invalid and onChange emits []; the server still checks).
// onChange(lines) fires on every change with the merged, valid lines ([] when empty/invalid).
import { tr } from "./i18n.js";
import { addRow, removeRow, rowsToLines, pricedLines, overStock, withinStock, parseQty, stockMap, available, searchFilter, variantLabel } from "./pickerlogic.js";
import { scanButton } from "./scanner.js";
import { findByCode, singleVariant } from "./lookup.js";

// Search box + result list. onPick(variantRecord) gets the record with expand.product.
// The camera button scans a label: a code that names one variant is picked straight away, anything
// else is put in the search box. scanContinuous keeps the camera open to scan item after item.
export function variantSearch({ onPick, placeholder, scanContinuous = false }) {
  const s = store({ q: "", results: [], busy: false, searched: false });
  let timer;
  let seq = 0;
  async function run() {
    const filter = searchFilter(s.q);
    if (!filter) {
      s.results = [];
      s.searched = false;
      s.busy = false;
      seq++; // drop any in-flight response for the old text
      return;
    }
    const my = ++seq;
    s.busy = true;
    try {
      const res = await app.pb.collection("variants").getList(1, 8, { filter, sort: "code", expand: "product", requestKey: null });
      if (my === seq) {
        s.results = res.items;
        s.searched = true;
      }
    } catch (err) {
      if (!err.isAbort && my === seq) s.results = [];
    }
    if (my === seq) s.busy = false;
  }
  function pick(v) {
    onPick(v);
    s.q = "";
    s.results = [];
    s.searched = false;
  }
  async function scanned(code) {
    let v = null;
    try {
      v = singleVariant(await findByCode(code));
    } catch (_) { /* fall back to a text search */ }
    if (v) {
      pick(v);
      return { ok: true };
    }
    s.q = code;
    run();
    return { ok: false, message: tr("scan.not_found", { code }) };
  }
  return t.div(
    { className: "ps-search-box" },
    t.div(
      { className: "ps-search-row" },
      t.i({ className: "ri-search-line ps-search-icon", ariaHidden: true }),
      t.input({
        type: "search", autocomplete: "off",
        placeholder: placeholder || (() => tr("picker.search")),
        value: () => s.q,
        oninput: (e) => { s.q = e.target.value; clearTimeout(timer); timer = setTimeout(run, 250); },
      }),
      scanButton({ onCode: scanned, continuous: scanContinuous }),
    ),
    () =>
      s.results.length
        ? t.ul(
            { className: "ps-results" },
            s.results.map((v) =>
              t.li({ rid: v.id }, t.button({ type: "button", className: "ps-result", onclick: () => pick(v) }, t.span({ className: "ps-code txt-code" }, v.code), t.span({ className: "ps-result-label" }, variantLabel(v)), t.i({ className: "ri-add-circle-line ps-result-add", ariaHidden: true }))),
            ),
          )
        : "",
    () => (s.searched && !s.results.length && !s.busy ? t.p({ className: "txt-hint" }, () => tr("picker.none")) : ""),
  );
}

export function linePicker({ hubId, onChange, withPrice = false, capToAvailable = false }) {
  const d = store({ hub: typeof hubId === "function" ? hubId() : hubId || "", rows: [], stock: {} });
  let seq = 0;

  const valid = () => !capToAvailable || withinStock(d.rows, d.stock);
  const current = () => (valid() ? rowsToLines(d.rows) || [] : []);
  function emit() {
    onChange?.(current());
  }
  async function refresh() {
    if (!d.hub) {
      d.stock = {};
      return;
    }
    const my = ++seq;
    try {
      const recs = await app.pb.collection("stock").getFullList({ filter: `hub = "${d.hub}"`, requestKey: null });
      if (my === seq) { d.stock = stockMap(recs); if (capToAvailable) emit(); }
    } catch (err) {
      if (!err.isAbort && my === seq) d.stock = {};
    }
  }

  function rowView(row) {
    const bad = () => row.quantity <= 0 || (capToAvailable && overStock(row, d.stock));
    // the +/- buttons write the same text the quantity box would get
    const step = (n) => {
      const q = Math.max(1, (row.quantity || 0) + n);
      row.text = String(q);
      row.quantity = parseQty(row.text);
      emit();
    };
    return t.div(
      { rid: row.variant, className: "ps-line" },
      t.div(
        { className: "ps-line-main" },
        t.span({ className: "ps-code txt-code" }, row.code),
        t.span({ className: "ps-line-label" }, row.label),
        t.small({ className: "txt-hint" }, () => tr("picker.available", { n: available(d.stock, row.variant) })),
      ),
      t.div(
        { className: "ps-stepper" },
        t.button({ type: "button", className: "btn sm transparent circle", title: () => tr("picker.less"), "aria-label": () => tr("picker.less"), disabled: () => row.quantity <= 1, onclick: () => step(-1) }, t.i({ className: "ri-subtract-line", ariaHidden: true })),
        t.input({
          type: "text", inputMode: "numeric", className: () => "ps-qty" + (bad() ? " invalid" : ""), "aria-label": () => tr("picker.qty"),
          value: () => row.text,
          oninput: (e) => { row.text = e.target.value; row.quantity = parseQty(e.target.value); emit(); },
        }),
        t.button({ type: "button", className: "btn sm transparent circle", title: () => tr("picker.more"), "aria-label": () => tr("picker.more"), onclick: () => step(1) }, t.i({ className: "ri-add-line", ariaHidden: true })),
      ),
      t.button({ type: "button", className: "btn sm transparent danger circle", title: () => tr("picker.remove"), onclick: () => { d.rows = removeRow(d.rows, row.variant); emit(); } }, t.i({ className: "ri-delete-bin-line" })),
    );
  }

  const el = t.div(
    { className: "ps-picker" },
    variantSearch({ onPick: (v) => { d.rows = addRow(d.rows, v); emit(); }, scanContinuous: true }),
    () => (d.rows.length ? t.div({ className: "ps-lines" }, d.rows.map(rowView)) : t.p({ className: "txt-hint" }, () => tr("picker.empty"))),
  );

  el.setHub = (id) => {
    if (id === d.hub) return;
    d.hub = id || "";
    refresh();
  };
  el.refresh = refresh;
  el.reset = () => { d.rows = []; emit(); refresh(); };
  el.lines = current;
  el.priced = () => (withPrice && valid() ? pricedLines(d.rows) : []);
  refresh();
  return el;
}
