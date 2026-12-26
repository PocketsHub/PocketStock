// Barcode labels page: pick items (search or scan), set how many labels each, design and print.
import { tr } from "../lib/i18n.js";
import { emptyState, itemName, pageHeader, panel, thumb } from "../lib/ui.js";
import { formatMoney } from "../lib/money.js";
import { variantSearch } from "../lib/linePicker.js";
import { variantLabel } from "../lib/pickerlogic.js";
import { loadCurrency } from "../lib/reportview.js";
import { labelDesigner, loadPrefs } from "../lib/labelDesigner.js";
import { labelItem, LIMITS } from "../lib/labels.js";

export function pageLabels() {
  app.store.title = tr("nav.labels");
  const data = store({ currency: "", items: [] });

  function add(v) {
    const i = data.items.findIndex((it) => it.id === v.id);
    if (i >= 0) {
      data.items[i].copies = Math.min(LIMITS.maxCopies, (Number(data.items[i].copies) || 0) + 1);
      return;
    }
    const item = labelItem(v, v.expand?.product, formatMoney(v.price, data.currency));
    item.copies = loadPrefs().copies;
    item.label = variantLabel(v);
    item.product = v.expand?.product || null;
    data.items.push(item);
  }
  const setCopies = (it, n) => (it.copies = Math.max(1, Math.min(LIMITS.maxCopies, Math.round(Number(n) || 1))));

  function itemRow(it) {
    return t.div(
      { rid: it.id, className: "ps-line" },
      thumb({ product: it.product, name: it.label }),
      t.div({ className: "ps-line-main" }, itemName(it.label), t.span({ className: "ps-code" }, it.code)),
      t.div(
        { className: "ps-stepper" },
        t.button({ type: "button", className: "btn sm transparent circle", "aria-label": () => tr("picker.less"), title: () => tr("picker.less"), disabled: () => Number(it.copies) <= 1, onclick: () => setCopies(it, Number(it.copies) - 1) }, t.i({ className: "ri-subtract-line", ariaHidden: true })),
        t.input({ type: "text", inputMode: "numeric", className: "ps-qty", "aria-label": () => tr("labels.copies"), value: () => String(it.copies), onchange: (e) => setCopies(it, e.target.value) }),
        t.button({ type: "button", className: "btn sm transparent circle", "aria-label": () => tr("picker.more"), title: () => tr("picker.more"), onclick: () => setCopies(it, Number(it.copies) + 1) }, t.i({ className: "ri-add-line", ariaHidden: true })),
      ),
      t.button({ type: "button", className: "btn sm transparent danger circle ps-line-remove", title: () => tr("picker.remove"), "aria-label": () => tr("picker.remove"), onclick: () => (data.items = data.items.filter((x) => x.id !== it.id)) }, t.i({ className: "ri-close-line", ariaHidden: true })),
    );
  }

  (async () => {
    data.currency = await loadCurrency();
  })();

  const items = panel(() => tr("labels.items"), { className: "ps-label-items" },
    variantSearch({ onPick: add, scanContinuous: true }),
    () => (data.items.length ? t.div({ className: "ps-lines" }, data.items.map(itemRow)) : emptyState("ri-barcode-box-line", "labels.items_empty")));

  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader("nav.labels"),
      labelDesigner({ items: () => data.items, showCopies: false, below: items }),
    ),
  );
}
