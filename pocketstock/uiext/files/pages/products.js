import { tr, errorText } from "../lib/i18n.js";
import { pageHeader, emptyState } from "../lib/ui.js";
import { innerScreen } from "../lib/sheet.js";
import { formatMoney, parseMoney } from "../lib/money.js";
import { can } from "../lib/nav.js";
import { newId, priceRange, singleRows } from "../lib/catalog.js";
import { scanButton } from "../lib/scanner.js";
import { findByCode } from "../lib/lookup.js";
import { openLabelDesigner } from "../lib/labelDesigner.js";
import { labelItem } from "../lib/labels.js";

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
  function openForm(p) {
    formSeq++;
    data.error = "";
    data.file = null;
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

  const field = (label, ...children) => t.div({ className: "field" }, t.label({}, () => tr(label)), ...children);

  function rowView(row) {
    return t.div(
      { rid: row.key, className: "ps-variant-row" },
      row.code ? t.span({ className: "ps-code txt-code" }, row.code) : "",
      row.code && row.id
        ? t.button({ type: "button", className: "btn sm transparent circle", title: () => tr("labels.print_label"), "aria-label": () => tr("labels.print_label"), onclick: () => printLabels({ name: data.name }, [{ id: row.id, code: row.code, name: row.name, size: row.size, color: row.color, price: parseMoney(row.price) ?? 0, active: true }]) }, t.i({ className: "ri-barcode-line", ariaHidden: true }))
        : "",
      () =>
        data.hasSizes
        ? [
            t.input({ type: "text", placeholder: () => tr("products.variant_name"), value: () => row.name, oninput: (e) => (row.name = e.target.value) }),
            t.input({ type: "text", placeholder: () => tr("products.size"), value: () => row.size, oninput: (e) => (row.size = e.target.value) }),
            t.input({ type: "text", placeholder: () => tr("products.color"), value: () => row.color, oninput: (e) => (row.color = e.target.value) }),
          ]
        : "",
      t.input({ type: "text", inputMode: "decimal", placeholder: () => tr("products.price") + (data.currency ? " (" + data.currency + ")" : ""), value: () => row.price, oninput: (e) => (row.price = e.target.value) }),
      () =>
        data.hasSizes
        ? t.button({ type: "button", className: "btn sm transparent danger circle", title: () => tr("products.remove_variant"), onclick: () => removeRow(row) }, t.i({ className: "ri-delete-bin-line" }))
        : "",
    );
  }

  function formView() {
    return t.form(
      { className: "ps-form", onsubmit: (e) => { e.preventDefault(); save(); } },
      data.code ? t.p({ className: "ps-codeline" }, () => tr("products.code") + ": ", t.strong({ className: "txt-code" }, data.code)) : "",
      field("products.name", t.input({ type: "text", required: true, value: () => data.name, oninput: (e) => (data.name = e.target.value) })),
      field("products.description", t.textarea({ rows: 2, value: () => data.description, oninput: (e) => (data.description = e.target.value) })),
      field(
        "products.image",
        () => (data.image && !data.file ? t.img({ className: "ps-thumb", src: app.pb.files.getURL({ collectionId: "products", collectionName: "products", id: data.id }, data.image, { thumb: "100x100" }), alt: "" }) : ""),
        t.input({ type: "file", accept: "image/jpeg,image/png,image/webp,image/heic", onchange: (e) => (data.file = e.target.files[0] || null) }),
      ),
      t.div(
        { className: "field" },
        t.input({
          id: "ps-has-sizes", type: "checkbox", className: "switch", checked: () => data.hasSizes,
          disabled: () => !data.isNew && data.rows.filter((r) => r.active).length > 1,
          onchange: (e) => { data.hasSizes = e.target.checked; },
        }),
        t.label({ htmlFor: "ps-has-sizes" }, () => tr("products.has_sizes")),
      ),
      t.div(
        { className: "field" },
        t.input({ id: "ps-active", type: "checkbox", className: "switch", checked: () => data.active, onchange: (e) => (data.active = e.target.checked) }),
        t.label({ htmlFor: "ps-active" }, () => tr("products.active")),
      ),
      t.div({ className: "ps-variants" }, t.h6({}, () => tr("products.variants")), () => (data.hasSizes ? data.rows.filter((r) => r.active) : singleRows(data.rows)).map(rowView)),
      () =>
        data.hasSizes
          ? t.button({ type: "button", className: "btn sm secondary", onclick: () => data.rows.push(emptyRow()) }, t.i({ className: "ri-add-line" }), t.span({ className: "txt" }, () => tr("products.add_variant")))
          : "",
      () => (data.error ? t.div({ className: "alert danger ps-error", role: "alert" }, data.error) : ""),
      t.div(
        { className: "ps-actions" },
        t.button({ type: "button", className: "btn transparent", onclick: closeForm }, () => (data.isNew ? tr("common.cancel") : tr("common.done"))),
        t.button({ type: "submit", className: () => "btn expanded-sm" + (data.saving ? " loading" : ""), disabled: () => data.saving }, t.i({ className: "ri-save-3-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("common.save"))),
      ),
    );
  }

  function priceText(p) {
    const r = priceRange(p.variants.filter((v) => v.active));
    if (!r) return "-";
    return r.min === r.max ? formatMoney(r.min, data.currency) : formatMoney(r.min, "") + " - " + formatMoney(r.max, data.currency);
  }

  function listView() {
    return t.div(
      {},
      t.div(
        { className: "ps-toolbar" },
        t.div(
          { className: "ps-search-row ps-search" },
          t.i({ className: "ri-search-line ps-search-icon", ariaHidden: true }),
          t.input({ type: "search", placeholder: () => tr("products.search"), value: () => data.q, oninput: (e) => { data.q = e.target.value; clearTimeout(data._t); data._t = setTimeout(load, 250); } }),
          scanButton({ onCode: scanned }),
        ),
        t.div(
          { className: "field ps-inline" },
          t.input({ id: "ps-inactive", type: "checkbox", className: "switch", checked: () => data.showInactive, onchange: (e) => { data.showInactive = e.target.checked; load(); } }),
          t.label({ htmlFor: "ps-inactive" }, () => tr("products.show_inactive")),
        ),
      ),
      () => (data.loading && !data.items.length ? t.p({ className: "txt-hint" }, () => tr("common.loading")) : ""),
      () => (!data.loading && !data.items.length ? emptyState("ri-price-tag-3-line", "products.empty") : ""),
      t.div(
        { className: "ps-table-wrap" },
        () =>
          data.items.length
            ? t.table(
                { className: "table ps-table ps-cards" },
                t.thead({}, t.tr({}, t.th({}, () => tr("products.code")), t.th({}, () => tr("products.name")), t.th({}, () => tr("products.variants")), t.th({}, () => tr("products.price")), t.th({}))),
                t.tbody(
                  {},
                  data.items.map((p) =>
                    t.tr(
                      { rid: p.id, className: p.active ? "" : "faded" },
                      t.td({ className: "txt-code ps-cell-code", "html-data-label": () => tr("products.code") }, p.code),
                      t.td({ className: "ps-cell-title", "html-data-label": () => tr("products.name") },
                        p.image ? t.img({ className: "ps-row-thumb", alt: "", loading: "lazy", src: app.pb.files.getURL(p, p.image, { thumb: "100x100" }) }) : "",
                        t.span({}, p.name), p.active ? "" : t.small({ className: "txt-hint" }, " (" + tr("products.inactive") + ")")),
                      t.td({ "html-data-label": () => tr("products.variants") }, String(p.variants.filter((v) => v.active).length)),
                      t.td({ className: "ps-cell-price", "html-data-label": () => tr("products.price") }, priceText(p)),
                      t.td(
                        { className: "ps-cell-actions" },
                        t.button({ type: "button", className: "btn sm transparent circle", title: () => tr("labels.print_labels"), "aria-label": () => tr("labels.print_labels"), disabled: !p.variants.some((v) => v.active), onclick: () => printLabels(p, p.variants) }, t.i({ className: "ri-barcode-line", ariaHidden: true })),
                        can.editProducts ? t.button({ type: "button", className: "btn sm transparent circle", title: () => tr("products.edit"), "aria-label": () => tr("products.edit"), onclick: () => edit(p) }, t.i({ className: "ri-edit-line", ariaHidden: true })) : "",
                      ),
                    ),
                  ),
                ),
              )
            : "",
      ),
    );
  }

  load();

  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader(
        "nav.products",
        { back: () => (data.mode === "form" ? closeForm : null) },
        () => (can.editProducts && data.mode === "list" ? t.button({ type: "button", className: "btn sm", onclick: () => openForm(null) }, t.i({ className: "ri-add-line" }), t.span({ className: "txt" }, () => tr("products.new"))) : ""),
      ),
      () => (data.mode === "form" && can.editProducts ? formView() : listView()),
    ),
  );
}
