import { tr, trn, errorText } from "../lib/i18n.js";
import { activeBadge, badge, emptyState, errorBox, icon, isPhone, loadingRow, pageHeader, panel, thumb, toggle } from "../lib/ui.js";
import { innerScreen } from "../lib/sheet.js";
import { formatMoney, parseMoney } from "../lib/money.js";
import { can } from "../lib/nav.js";
import { newId, priceRange, singleRows } from "../lib/catalog.js";
import { scanButton } from "../lib/scanner.js";
import { findByCode } from "../lib/lookup.js";
import { openLabelDesigner } from "../lib/labelDesigner.js";
import { labelItem } from "../lib/labels.js";
import { field, optionalField } from "../lib/historyView.js";

const emptyRow = () => ({ key: newId(), id: "", code: "", name: "", size: "", color: "", price: "", active: true });

export function pageProducts() {
  app.store.title = tr("app.name");

  const data = store({
    loading: true,
    items: [], // [{...product, variants: []}]
    currency: "",
    q: "",
    showInactive: false,
    mode: "list", // list | form
    // form state
    id: "",
    isNew: true,
    saving: false,
    error: "",
    code: "",
    name: "",
    description: "",
    active: true,
    image: "", // existing file name
    file: null,
    preview: "", // the picked photo, before it is saved
    hasSizes: false,
    rows: [],
  });

  async function load() {
    data.loading = true;
    try {
      if (!data.currency) {
        const s = await app.pb.collection("stock_settings").getFirstListItem("");
        data.currency = s.currency || "";
      }
      const q = data.q.trim().replace(/[\\"]/g, "");
      const filters = [];
      if (!data.showInactive) filters.push("active = true");
      if (q) filters.push(`(code ~ "${q}" || name ~ "${q}")`);
      const products = await app.pb.collection("products").getFullList({ sort: "code", filter: filters.join(" && ") });
      const variants = await app.pb.collection("variants").getFullList({ sort: "code", filter: data.showInactive ? "" : "active = true" });
      const byProduct = {};
      for (const v of variants) (byProduct[v.product] ||= []).push(v);
      data.items = products.map((p) => ({ ...p, variants: byProduct[p.id] || [] }));
    } catch (err) {
      if (!err.isAbort) app.toasts.error(errorText(err));
    }
    data.loading = false;
  }

  // each opened form gets a number, so a save that answers late only touches the form it came from
  let formSeq = 0;
  function setFile(f) {
    if (data.preview) URL.revokeObjectURL(data.preview);
    data.file = f;
    data.preview = f ? URL.createObjectURL(f) : "";
  }
  function openForm(p) {
    formSeq++;
    data.error = "";
    setFile(null);
    data.saving = false;
    if (!p) {
      Object.assign(data, { mode: "form", id: newId(), isNew: true, code: "", name: "", description: "", active: true, image: "", hasSizes: false, rows: [emptyRow()] });
      return;
    }
    const rows = p.variants.map((v) => ({ key: v.id, id: v.id, code: v.code, name: v.name, size: v.size, color: v.color, price: formatMoney(v.price, ""), active: v.active }));
    const activeRows = rows.filter((r) => r.active);
    Object.assign(data, {
      mode: "form", id: p.id, isNew: false, code: p.code, name: p.name, description: p.description || "", active: p.active,
      image: p.image || "", hasSizes: activeRows.length > 1 || activeRows.some((r) => r.name !== ""),
      rows: rows.length ? rows : [emptyRow()],
    });
  }

  async function edit(p) {
    // open with the freshest variants, including inactive ones (so they can be reactivated)
    try {
      const variants = await app.pb.collection("variants").getFullList({ filter: `product = "${p.id}"`, sort: "code" });
      openForm({ ...p, variants });
    } catch (err) {
      app.toasts.error(errorText(err));
    }
  }

  function removeRow(row) {
    if (row.id) row.active = false; // stock history references it: deactivate, never delete
    else data.rows = data.rows.filter((r) => r.key !== row.key);
  }

  function productBody() {
    const body = { name: data.name.trim(), description: data.description, active: data.active };
    if (data.isNew) body.id = data.id;
    if (!data.file) return body;
    const fd = new FormData();
    for (const [k, v] of Object.entries(body)) fd.append(k, String(v));
    fd.append("image", data.file);
    return fd;
  }

  async function save() {
    data.error = "";
    if (!data.name.trim()) {
      data.error = tr("products.err_name");
      return;
    }
    const rows = data.hasSizes ? data.rows : singleRows(data.rows);
    if (!data.hasSizes && rows.length) rows[0].active = true; // single-variant mode: the shown row is always live
    const live = rows.filter((r) => r.active);
    if (!live.length) {
      data.error = tr("products.err_variants");
      return;
    }
    const bodies = [];
    for (const r of rows) {
      const price = parseMoney(r.price);
      if (r.active && price === null) {
        data.error = tr("products.err_price");
        return;
      }
      if (r.active && data.hasSizes && !(r.name.trim() || r.size.trim() || r.color.trim())) {
        data.error = tr("products.err_variant_name");
        return;
      }
      bodies.push({
        row: r,
        body: {
          product: data.id,
          name: data.hasSizes ? r.name.trim() : "",
          size: data.hasSizes ? r.size.trim() : "",
          color: data.hasSizes ? r.color.trim() : "",
          price: price ?? 0,
          active: r.active,
        },
      });
    }
    data.saving = true;
    const seq = formSeq;
    const here = () => screen.alive() && seq === formSeq && data.mode === "form"; // still on the form that was saved
    try {
      const batch = app.pb.createBatch();
      if (data.isNew) batch.collection("products").create(productBody());
      else batch.collection("products").update(data.id, productBody());
      for (const { row, body } of bodies) {
        if (row.id) batch.collection("variants").update(row.id, body);
        else if (row.active) batch.collection("variants").create(body);
      }
      await batch.send();
      app.toasts.success(tr("products.saved"));
      const id = data.id;
      if (here()) {
        data.isNew = false; // saved: a second Save updates it
        try {
          const p = await app.pb.collection("products").getOne(id);
          const variants = await app.pb.collection("variants").getFullList({ filter: `product = "${id}"`, sort: "code" });
          if (here()) openForm({ ...p, variants });
        } catch (_) {
          if (here()) data.mode = "list"; // saved, but couldn't be shown again: back to the list
        }
      }
      if (screen.alive()) load(); // closed (Back) while saving: the list shows the saved product
    } catch (err) {
      if (here()) data.error = errorText(err);
      else app.toasts.error(errorText(err)); // the form is gone: say so where it can be seen
    }
    if (seq === formSeq) data.saving = false;
  }

  function closeForm() {
    data.mode = "list";
    load().then(() => screen.restore());
  }
  const screen = innerScreen({ isOpen: () => data.mode === "form", onBack: closeForm });

  // barcode labels for the product's active variants (or one variant)
  function printLabels(p, variants) {
    const live = variants.filter((v) => v.active && v.code);
    if (!live.length) return;
    openLabelDesigner(live.map((v) => labelItem(v, p, formatMoney(v.price, data.currency))), () => tr("labels.title_for", { name: p.name }));
  }

  // a scanned code shows that product in the list (a variant code finds its product)
  async function scanned(code) {
    let q = code;
    try {
      const found = await findByCode(code, { includeInactive: true });
      if (found?.variant) q = found.variant.expand?.product?.code || code;
      else if (found?.product) q = found.product.code;
      if (found && !data.showInactive && !(found.variant?.expand?.product || found.product)?.active) data.showInactive = true;
    } catch (_) { /* plain text search */ }
    data.q = q;
    load();
  }

  const text = (get, set, extra = {}) => t.input({ type: "text", value: get, oninput: (e) => set(e.target.value), ...extra });
  const priceLabel = () => tr("products.price") + (data.currency ? " (" + data.currency + ")" : "");
  const cell = (label, input) => t.label({ className: "ps-vcell" }, t.span({}, label), input);

  function rowView(row) {
    return t.div(
      { rid: row.key, className: "ps-variant-row" },
      () => (data.hasSizes
        ? [
            cell(() => tr("products.name"), text(() => row.name, (v) => (row.name = v))),
            cell(() => tr("products.size"), text(() => row.size, (v) => (row.size = v))),
            cell(() => tr("products.color"), text(() => row.color, (v) => (row.color = v))),
          ]
        : ""),
      cell(priceLabel, text(() => row.price, (v) => (row.price = v), { inputMode: "decimal", dir: "ltr" })),
      t.div({ className: "ps-variant-tools" },
        row.code ? t.span({ className: "ps-code" }, row.code) : t.span({ className: "ps-quiet" }, () => tr("products.new_code")),
        row.code && row.id
          ? t.button({ type: "button", className: "ps-round is-plain", title: () => tr("labels.print_label"), "aria-label": () => tr("labels.print_label"), onclick: () => printLabels({ name: data.name }, [{ id: row.id, code: row.code, name: row.name, size: row.size, color: row.color, price: parseMoney(row.price) ?? 0, active: true }]) }, icon("ri-printer-line"))
          : "",
        () => (data.hasSizes
          ? t.button({ type: "button", className: "ps-round is-plain is-danger", title: () => tr("products.remove_variant"), "aria-label": () => tr("products.remove_variant"), onclick: () => removeRow(row) }, icon("ri-close-line"))
          : "")),
    );
  }

  const picture = () => {
    const src = data.preview || (data.image ? app.pb.files.getURL({ collectionId: "products", collectionName: "products", id: data.id }, data.image, { thumb: "100x100" }) : "");
    return src ? t.img({ src, alt: "" }) : icon("ri-image-add-line");
  };
  const saveButton = (cls) => t.button({ type: "submit", "html-form": "ps-product-form", className: () => cls + (data.saving ? " loading" : ""), disabled: () => data.saving }, icon("ri-check-line"), t.span({ className: "txt" }, () => tr("common.save")));

  function formView() {
    return t.form(
      { id: "ps-product-form", className: "ps-form ps-cols ps-product-form", onsubmit: (e) => { e.preventDefault(); if (!data.saving) save(); } },
      t.div({ className: "ps-col" },
        errorBox(() => data.error),
        panel(() => tr("products.details"), {},
          field("products.name", text(() => data.name, (v) => (data.name = v), { required: true, "aria-label": () => tr("products.name") })),
          optionalField("products.description", t.textarea({ rows: 2, "aria-label": () => tr("products.description"), value: () => data.description, oninput: (e) => (data.description = e.target.value) }))),
        panel(() => (data.hasSizes ? tr("products.variants") : tr("products.price")), {
          aside: () => (data.hasSizes ? t.button({ type: "button", className: "btn sm ps-soft", onclick: () => data.rows.push(emptyRow()) }, icon("ri-add-line"), t.span({ className: "txt" }, () => tr("products.add_variant"))) : ""),
        },
          toggle({
            id: "ps-has-sizes", checked: () => data.hasSizes, onChange: (on) => (data.hasSizes = on), label: () => tr("products.has_sizes"),
            disabled: () => !data.isNew && data.rows.filter((r) => r.active).length > 1,
          }),
          t.div({ className: () => "ps-variants" + (data.hasSizes ? "" : " is-single") },
            () => (data.hasSizes ? data.rows.filter((r) => r.active) : singleRows(data.rows)).map(rowView)))),
      t.div({ className: "ps-side-col" },
        panel(() => tr("products.image"), {},
          t.label({ className: "ps-image-pick" },
            t.span({ className: "ps-image-frame" }, picture),
            t.span({ className: "ps-row-main" },
              t.strong({}, () => tr(data.image || data.file ? "products.change_image" : "products.add_image")),
              t.span({ className: "ps-row-sub" }, () => data.file?.name || tr("products.image_hint"))),
            t.input({ type: "file", className: "ps-file-hidden", accept: "image/jpeg,image/png,image/webp,image/heic", onchange: (e) => setFile(e.target.files[0] || null) }))),
        panel(() => tr("hubs.status"), {},
          toggle({ id: "ps-active", checked: () => data.active, onChange: (on) => (data.active = on), label: () => tr("products.active"), hint: () => tr("products.active_hint") })),
        () => (data.code ? panel(() => tr("products.code"), {}, t.strong({ className: "ps-code is-large" }, data.code), t.p({ className: "ps-quiet" }, () => tr("products.code_hint"))) : "")),
      t.div({ className: "ps-actions ps-phone-only" }, saveButton("btn")),
    );
  }

  function priceText(p) {
    const r = priceRange(p.variants.filter((v) => v.active));
    if (!r) return "–";
    return r.min === r.max ? formatMoney(r.min, data.currency) : formatMoney(r.min, "") + " – " + formatMoney(r.max, data.currency);
  }
  const live = (p) => p.variants.filter((v) => v.active);
  const printButton = (p) => t.button({ type: "button", className: "ps-round is-plain", title: () => tr("labels.print_labels"), "aria-label": () => tr("labels.print_labels"), disabled: !live(p).length, onclick: () => printLabels(p, p.variants) }, icon("ri-printer-line"));
  const identity = (p, sub) => t.span({ className: "ps-item" }, thumb({ product: p }), t.span({ className: "ps-row-main" }, t.strong({}, p.name), t.span({ className: "ps-row-sub" }, sub)));
  const end = (p) => (p.active ? t.span({ className: "ps-num ps-row-value" }, priceText(p)) : badge(() => tr("common.inactive")));

  const phoneList = () => t.ul({ className: "ps-rows is-card" }, data.items.map((p) => {
    const row = identity(p, () => p.code + " · " + trn("products.variants_n", live(p).length));
    return t.li({ rid: p.id, className: can.editProducts ? "" : "ps-row" }, can.editProducts
      ? t.button({ type: "button", className: "ps-row", onclick: () => edit(p) }, row, end(p))
      : [row, end(p), printButton(p)]);
  }));

  const table = () => t.div({ className: "ps-table-wrap is-framed" }, t.table(
    { className: "ps-table" },
    t.thead({}, t.tr({}, t.th({}, () => tr("products.product")), t.th({ className: "ps-num" }, () => tr("products.variants")), t.th({ className: "ps-num" }, () => tr("products.price")), t.th({}, () => tr("hubs.status")), t.th({}))),
    t.tbody({}, data.items.map((p) => t.tr({ rid: p.id },
      t.td({ className: "ps-cell-title" }, identity(p, t.span({ className: "ps-code" }, p.code))),
      t.td({ className: "ps-num" }, String(live(p).length)),
      t.td({ className: "ps-num" }, priceText(p)),
      t.td({}, activeBadge(p.active)),
      t.td({ className: "ps-cell-actions" },
        printButton(p),
        can.editProducts ? t.button({ type: "button", className: "ps-round is-plain", title: () => tr("products.edit"), "aria-label": () => tr("products.edit"), onclick: () => edit(p) }, icon("ri-pencil-line")) : ""))))));

  function listView() {
    return t.div(
      { className: "ps-stack" },
      t.div(
        { className: "ps-toolbar" },
        t.div(
          { className: "ps-search-row ps-search" },
          t.i({ className: "ri-search-line ps-search-icon", ariaHidden: true }),
          t.input({ type: "search", enterKeyHint: "search", "aria-label": () => tr("products.search"), placeholder: () => tr("products.search"), value: () => data.q, oninput: (e) => { data.q = e.target.value; clearTimeout(data._t); data._t = setTimeout(load, 250); } }),
          scanButton({ onCode: scanned }),
        ),
        toggle({ id: "ps-inactive", checked: () => data.showInactive, onChange: (on) => { data.showInactive = on; load(); }, label: () => tr("products.show_inactive") }),
      ),
      () => (data.items.length ? (isPhone() ? phoneList() : table()) : data.loading ? loadingRow() : emptyState("ri-price-tag-3-line", "products.empty")),
    );
  }

  load();

  const inForm = () => data.mode === "form";
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader(
        "nav.products",
        {
          back: () => (inForm() ? closeForm : null),
          title: () => (inForm() ? data.name.trim() || tr("products.new") : ""),
          sub: () => (inForm() ? data.code || tr("products.new_hint") : ""),
        },
        () => {
          if (!can.editProducts) return "";
          if (!inForm()) return t.button({ type: "button", className: "btn", title: () => tr("products.new"), onclick: () => openForm(null) }, icon("ri-add-line"), t.span({ className: "txt" }, () => tr("products.new")));
          if (isPhone()) return "";
          return [
            t.button({ type: "button", className: "btn ps-line-btn", onclick: closeForm }, t.span({ className: "txt" }, () => (data.isNew ? tr("common.cancel") : tr("common.done")))),
            saveButton("btn"),
          ];
        },
      ),
      () => (data.mode === "form" && can.editProducts ? formView() : listView()),
    ),
  );
}
