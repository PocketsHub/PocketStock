// Shared bits for the home and reports pages.
import { tr } from "./i18n.js";

export async function loadCurrency() {
  try {
    return (await app.pb.collection("stock_settings").getFirstListItem("", { requestKey: null })).currency || "";
  } catch (_) {
    return "";
  }
}

// seller name; sales made by a superuser have an empty seller id
export function sellerName(r) {
  return r.seller ? r.sellerName || r.seller : tr("reports.superuser");
}

// a scrollable table; cols: [{head: () => text, cell: (row) => text, num?: bool}]
export function dataTable(cols, rows) {
  return t.div(
    { className: "ps-table-wrap" },
    t.table(
      { className: "table ps-table ps-cards" },
      t.thead({}, t.tr({}, cols.map((c) => t.th({ className: c.num ? "ps-num" : "" }, c.head)))),
      t.tbody({}, rows.map((r) => t.tr({}, cols.map((c, i) => t.td({ className: (c.num ? "ps-num" : "") + (i === 0 ? " ps-cell-title" : ""), "html-data-label": c.head }, String(c.cell(r)))))))
    )
  );
}
