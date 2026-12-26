// Reusable line picker: search variants by code/name, add quantity rows, show available stock at a hub.
//
//   const picker = linePicker({ hubId, onChange });  // hubId: string | () => string (initial value)
//   picker.setHub(id)   // change the hub whose stock is shown (reloads availability)
//   picker.refresh()    // reload availability (call after a successful action)
//   picker.reset()      // clear all rows
//   picker.add(variant) // add one of a variant (record with expand.product)
//   picker.lines()      // current merged [{variant, quantity}] ([] when empty or any row invalid)
//   picker.priced()     // with withPrice: merged [{variant, quantity, price, list}] ([] when empty/invalid)
// Options: withPrice (rows have a box to change the unit price; priced() available), capToAvailable (a quantity above the
// available stock marks the row invalid and onChange emits []; the server still checks).
// onChange(lines) fires on every change with the merged, valid lines ([] when empty/invalid).
import { tr } from "./i18n.js";
import { addRow, removeRow, rowsToLines, pricedLines, overStock, withinStock, parseQty, stockMap, available, searchFilter, typedPrice, variantLabel } from "./pickerlogic.js";
import { scanButton } from "./scanner.js";
import { findByCode, singleVariant } from "./lookup.js";
import { formatMoney, parseMoney } from "./money.js";
import { emptyState, itemName, thumb } from "./ui.js";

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
        type: "search", enterKeyHint: "search", autocomplete: "off", "aria-label": () => tr("picker.search"),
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
              t.li({ rid: v.id }, t.button({ type: "button", className: "ps-result", onclick: () => pick(v) }, thumb({ product: v.expand?.product }), t.span({ className: "ps-row-main" }, itemName(variantLabel(v)), t.span({ className: "ps-code" }, v.code)), t.i({ className: "ri-add-line ps-result-add", ariaHidden: true }))),
            ),
          )
        : "",
    () => (s.searched && !s.results.length && !s.busy ? t.p({ className: "txt-hint" }, () => tr("picker.none")) : ""),
  );
}

export function linePicker({ hubId, onChange, withPrice = false, capToAvailable = false, stockKey = "picker.available" }) {
  const d = store({ hub: typeof hubId === "function" ? hubId() : hubId || "", rows: [], stock: {}, known: false });
  let seq = 0;
  const pictures = {}; // variant id -> its product, for the row's picture

  // Until the stock is loaded (slow or lost connection) it is unknown, not 0: rows stay valid, the
  // row shows a dash and the server has the last word when saving.
  const valid = () => d.rows.every((r) => r.price !== null) && (!capToAvailable || !d.known || withinStock(d.rows, d.stock));
  const current = () => (valid() ? rowsToLines(d.rows) || [] : []);
  function emit() {
    onChange?.(current());
  }
  let retry;
  let fails = 0;
  async function refresh() {
    clearTimeout(retry);
    if (!d.hub) {
      d.stock = {};
      d.known = false;
      return;
    }
    const my = ++seq;
    try {
      const recs = await app.pb.collection("stock").getFullList({ filter: `hub = "${d.hub}"`, requestKey: null });
      if (my === seq) { fails = 0; d.stock = stockMap(recs); d.known = true; if (capToAvailable) emit(); }
    } catch (err) {
      // keep the last known numbers and try again while the picker is on screen
      if (my === seq) retry = setTimeout(() => { if (el.isConnected) refresh(); }, Math.min(1500 * 2 ** fails++, 15000));
    }
  }

  // Rows are keyed by variant, so a row's element outlives a change of the row object (scanning the
  // same code again). Read and write the current row through its id, never a captured object.
  const rowOf = (id) => d.rows.find((r) => r.variant === id);
  function setQty(id, text) {
    const r = rowOf(id);
    if (!r) return;
    r.text = text;
    r.quantity = parseQty(text);
    emit();
  }
  function setPrice(id, text) {
    const r = rowOf(id);
    if (!r) return;
    r.priceText = text;
    r.price = typedPrice(text, r.list, parseMoney);
    emit();
  }
  // the box holds plain digits ("12500.00"), without the spaces between thousands
  const priceText = (n) => (n / 100).toFixed(2);
  function priceBox(id, row) {
    const changed = () => row().price !== row().list;
    return t.div({ className: "ps-price" },
      t.input({
        type: "text", inputMode: "decimal", autocomplete: "off", dir: "ltr",
        className: () => "ps-price-in" + (row().price === null ? " invalid" : changed() ? " is-changed" : ""),
        title: () => tr("picker.price"), "aria-label": () => tr("picker.price"), "aria-invalid": () => (row().price === null ? "true" : "false"),
        value: () => row().priceText ?? priceText(row().list),
        onfocus: (e) => e.target.select(),
        oninput: (e) => setPrice(id, e.target.value),
        // tidy what was typed ("230" -> "230.00"); an emptied box shows the normal price again
        onblur: () => { const r = rowOf(id); if (r && r.price !== null) r.priceText = priceText(r.price); },
        onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } }, // Enter must not save the sale
      }),
      () => (row().quantity > 1 && row().price !== null ? t.small({ className: "ps-num ps-line-total" }, "= " + formatMoney(row().price * row().quantity)) : ""));
  }
  function rowView(first) {
    const id = first.variant;
    const row = () => rowOf(id) || first;
    const bad = () => row().quantity <= 0 || (capToAvailable && d.known && overStock(row(), d.stock));
    // the +/- buttons write the same text the quantity box would get
    const step = (n) => setQty(id, String(Math.max(1, (row().quantity || 0) + n)));
    return t.div(
      { rid: id, className: "ps-line" },
      thumb({ name: first.label.split(" · ")[0], product: pictures[id] }),
      t.div(
        { className: "ps-line-main" },
        itemName(first.label),
        t.small({ className: () => (bad() ? "txt-danger" : "txt-hint") },
          t.span({ className: "ps-code" }, first.code), () => (withPrice && row().price !== row().list ? [" · ", t.s({ title: tr("picker.list_price") }, formatMoney(row().list))] : ""), () => " · " + tr(stockKey, { n: d.known ? available(d.stock, id) : "–" })),
      ),
      t.div(
        { className: "ps-stepper" },
        t.button({ type: "button", className: "btn sm transparent circle", title: () => tr("picker.less"), "aria-label": () => tr("picker.less"), disabled: () => !(row().quantity > 1), onclick: () => step(-1) }, t.i({ className: "ri-subtract-line", ariaHidden: true })),
        t.input({
          type: "text", inputMode: "numeric", className: () => "ps-qty" + (bad() ? " invalid" : ""), "aria-label": () => tr("picker.qty"), "aria-invalid": () => (bad() ? "true" : "false"),
          value: () => row().text,
          oninput: (e) => setQty(id, e.target.value),
        }),
        t.button({ type: "button", className: "btn sm transparent circle", title: () => tr("picker.more"), "aria-label": () => tr("picker.more"), onclick: () => step(1) }, t.i({ className: "ri-add-line", ariaHidden: true })),
      ),
      withPrice ? priceBox(id, row) : "",
      t.button({ type: "button", className: "btn sm transparent danger circle ps-line-remove", title: () => tr("picker.remove"), "aria-label": () => tr("picker.remove"), onclick: () => { d.rows = removeRow(d.rows, id); emit(); } }, t.i({ className: "ri-close-line", ariaHidden: true })),
    );
  }

  // picking (or scanning) an item that is already listed adds one to its row in place, so the row
  // keeps working with its own buttons; a new item gets a new row
  function add(v) {
    if (v.expand?.product) pictures[v.id] = v.expand.product;
    const r = rowOf(v.id);
    if (r) setQty(v.id, String((r.quantity > 0 ? r.quantity : 0) + 1));
    else {
      d.rows = addRow(d.rows, v);
      emit();
    }
  }

  const el = t.div(
    { className: "ps-picker" },
    variantSearch({ onPick: add, scanContinuous: true }),
    () => (d.rows.length ? t.div({ className: "ps-lines" }, d.rows.map(rowView)) : emptyState("ri-qr-scan-2-line", "picker.empty")),
  );

  el.setHub = (id) => {
    if (id === d.hub) return;
    d.hub = id || "";
    d.stock = {}; // the other hub's numbers
    d.known = false;
    if (d.rows.length) emit();
    refresh();
  };
  el.refresh = refresh;
  el.reset = () => { d.rows = []; emit(); refresh(); };
  el.add = add;
  el.lines = current;
  el.priced = () => (withPrice && valid() ? pricedLines(d.rows) : []);
  refresh();
  return el;
}
