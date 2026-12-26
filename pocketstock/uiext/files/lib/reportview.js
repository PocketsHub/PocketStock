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

// a framed table; cols: [{head: () => text, cell: (row) => text | node, num?: bool}]; foot: cells of a total row
export function dataTable(cols, rows, foot) {
  return t.div(
    { className: "ps-table-wrap" },
    t.table(
      { className: "ps-table" },
      t.thead({}, t.tr({}, cols.map((c) => t.th({ className: c.num ? "ps-num" : "" }, c.head)))),
      t.tbody({}, rows.map((r) => t.tr({}, cols.map((c, i) => t.td({ className: (c.num ? "ps-num" : "") + (i === 0 ? " ps-cell-title" : "") }, c.cell(r)))))),
      foot ? t.tfoot({}, t.tr({}, foot.map((x, i) => t.td({ className: cols[i].num ? "ps-num" : "" }, x)))) : "",
    )
  );
}
