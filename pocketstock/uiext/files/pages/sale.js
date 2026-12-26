import { errorText, tr } from "../lib/i18n.js";
import { badge, errorBox, icon, moneyText, notAllowed, pageHeader, panel, segmented } from "../lib/ui.js";
import { postMultipart } from "../lib/api.js";
import { can, currentHub } from "../lib/nav.js";
import { linePicker } from "../lib/linePicker.js";
import { loadHubs, field, optionalField } from "../lib/historyView.js";
import { computeTotals, formatMoney, parseMoney } from "../lib/money.js";
import { saleLines } from "../lib/pickerlogic.js";
import { optionalPhone, receiptProblem, RECEIPT_TYPES, discountValue } from "../lib/salelogic.js";
import { prepareReceipt } from "../lib/receiptImage.js";
import { takeHandOff } from "../lib/handoff.js";

export function pageSale() {
  app.store.title = tr("app.name");
  const data = store({
    hubs: [], hub: "", lines: [], priced: [], name: "", phone: "", file: null, preview: "", fileError: "", fileBusy: false,
    dtype: "none", dtext: "", maxPct: 20, currency: "", saving: false, error: "", last: "",
  });
  let fileInput;

  const picker = linePicker({
    hubId: "", withPrice: true, capToAvailable: true,
    onChange: (l) => { data.lines = l; data.priced = picker.priced(); },
  });

  const isAdmin = () => can.manageAdmin;
  const active = () => data.hubs.filter((h) => h.active);
  const hubName = () => data.hubs.find((h) => h.id === data.hub)?.name || currentHub()?.name || "";
  const money = (n) => formatMoney(n, data.currency);

  // live totals: null value means the discount input is invalid
  const dvalue = () => discountValue(data.dtype, data.dtext, parseMoney);
  function totals() {
    const prices = {};
    const list = {};
    for (const l of data.priced) { prices[l.variant] = l.price; list[l.variant] = l.list; }
    const floor = isAdmin() ? null : list; // administrators can sell at any price
    const v = dvalue();
    if (v === null) return { ...computeTotals(data.priced, prices, "none", 0, data.maxPct, floor), error: "invalid_input" };
    return computeTotals(data.priced, prices, data.dtype, v, data.maxPct, floor);
  }
  const discountError = () => {
    const e = totals().error;
    if (!e || e === "price_too_low") return "";
    return e === "discount_too_high" ? tr("err.discount_too_high", { max_percent: data.maxPct }) : tr("err.invalid_input");
  };
  const priceError = () => (totals().error === "price_too_low" ? tr("err.price_too_low", { max_percent: data.maxPct }) : "");
  const phoneOk = () => optionalPhone(data.phone);
  const canSave = () => !data.saving && !data.fileBusy && data.lines.length > 0 && !!data.hub && phoneOk() && !totals().error;

  function clearPreview() {
    if (data.preview) URL.revokeObjectURL(data.preview);
    data.preview = "";
  }
  let fileSeq = 0;
  async function onFile(e) {
    const input = e.target;
    const my = ++fileSeq;
    data.fileError = "";
    data.fileBusy = false;
    data.file = null;
    clearPreview();
    const picked = input.files?.[0] || null;
    // the type allow-list applies to what the user picked; big photos are then shrunk in the
    // browser when it can decode them, and the size cap applies to the file actually uploaded
    let problem = receiptProblem(picked && { type: picked.type, size: 0 });
    let f = picked;
    if (!problem && picked) {
      data.fileBusy = true;
      f = await prepareReceipt(picked);
      if (my !== fileSeq) return; // another file was picked meanwhile
      data.fileBusy = false;
      problem = receiptProblem(f);
    }
    if (problem) {
      input.value = "";
      data.fileError = tr(problem === "type" ? "sale.err_receipt_type" : "sale.err_receipt_size");
      return;
    }
    data.file = f;
    if (f) data.preview = URL.createObjectURL(f);
  }
  function removePhoto() {
    fileSeq++;
    data.fileBusy = false;
    data.file = null;
    data.fileError = "";
    clearPreview();
    if (fileInput) fileInput.value = "";
  }
  function resetForm() {
    data.name = "";
    data.phone = "";
    removePhoto();
    data.dtype = "none";
    data.dtext = "";
    picker.reset();
  }

  async function init() {
    try {
      data.hubs = await loadHubs();
      const own = currentHub()?.id;
      data.hub = isAdmin() ? own || active()[0]?.id || "" : own || "";
      picker.setHub(data.hub);
    } catch (err) {
      data.error = errorText(err);
    }
    const scanned = takeHandOff("sale"); // "Sell this item" on the scan page
    if (scanned) picker.add(scanned);
    try {
      const s = await app.pb.collection("stock_settings").getFirstListItem("", { requestKey: null });
      data.currency = s.currency || "";
      if (Number.isInteger(s.max_discount_percent)) data.maxPct = s.max_discount_percent;
    } catch (_) { /* keep defaults; the server enforces the cap */ }
  }

  async function submit() {
    if (data.saving) return;
    data.error = "";
    if (!canSave()) return;
    data.saving = true;
    try {
      const payload = {
        hub: data.hub, client_name: data.name.trim(), client_phone: data.phone.trim(), lines: saleLines(data.priced),
        discount_type: data.dtype, discount_value: dvalue(),
      };
      const sale = await postMultipart("/api/stock/sales", payload, { receipt: data.file });
      app.toasts.success(tr("sale.saved", { total: money(sale.total) }));
      data.last = tr("sale.last_total", { total: money(sale.total) });
      resetForm();
    } catch (err) {
      data.error = errorText(err);
      picker.refresh();
    }
    data.saving = false;
  }

  // administrators choose the hub; everyone else sells from their own
  const hubChoice = () => (isAdmin()
    ? t.label({ className: "ps-inline-select" }, t.span({}, () => tr("sale.from")),
        t.select({ onchange: (e) => { data.hub = e.target.value; picker.setHub(data.hub); } }, () => active().map((h) => t.option({ value: h.id, selected: () => data.hub === h.id }, h.name))))
    : () => (hubName() ? badge(hubName(), "lime", { icon: "ri-store-2-line" }) : ""));

  const discountInput = () => t.div({ className: "ps-discount" },
    t.input({
      type: "text", inputMode: data.dtype === "amount" ? "decimal" : "numeric", "aria-label": () => tr("sale.discount_value"),
      placeholder: data.dtype === "percent" ? "%" : data.currency, value: () => data.dtext, oninput: (e) => (data.dtext = e.target.value),
    }),
    t.small({ className: "ps-quiet" }, () => tr("sale.max_discount", { max_percent: data.maxPct })));

  // no `capture`: phones offer the camera or the gallery (e.g. a payment screenshot)
  fileInput = t.input({ type: "file", className: "ps-file-hidden", tabIndex: -1, ariaHidden: true, accept: RECEIPT_TYPES.join(","), onchange: onFile });

  const receipt = () => (data.preview
    ? t.div({ className: "ps-photo" },
        t.img({ className: "ps-photo-img", src: data.preview, alt: () => tr("sale.receipt") }),
        t.span({ className: "ps-row-main" }, t.span({}, () => tr("sale.photo_ready"))),
        t.button({ type: "button", className: "btn sm transparent danger", onclick: removePhoto }, t.span({ className: "txt" }, () => tr("sale.remove_photo"))))
    : t.button({ type: "button", className: () => "ps-photo-pick" + (data.fileBusy ? " is-busy" : ""), disabled: () => data.fileBusy, onclick: () => fileInput.click() },
        t.i({ className: () => (data.fileBusy ? "ri-loader-4-line" : "ri-camera-line"), ariaHidden: true }),
        t.span({}, () => tr(data.fileBusy ? "sale.receipt_processing" : "sale.add_photo"))));

  function form() {
    return t.form(
      { className: "ps-form ps-cols", onsubmit: (e) => { e.preventDefault(); submit(); } },
      t.div({ className: "ps-col" },
        panel(() => tr("sale.section_items"), { aside: hubChoice() }, picker,
          () => (priceError() ? t.small({ className: "txt-danger", role: "alert" }, priceError()) : "")),
        panel(() => tr("sale.section_client"), {}, t.div({ className: "ps-row2" },
          optionalField("sale.client_name", t.input({ type: "text", autocomplete: "off", value: () => data.name, oninput: (e) => (data.name = e.target.value) })),
          optionalField(
            "sale.client_phone",
            t.input({ type: "tel", autocomplete: "off", dir: "ltr", className: () => (data.phone && !phoneOk() ? "invalid" : ""), value: () => data.phone, oninput: (e) => (data.phone = e.target.value) }),
            () => (data.phone && !phoneOk() ? t.small({ className: "txt-danger" }, tr("sale.err_phone")) : ""),
          )))),
      t.div({ className: "ps-side-col" },
        panel(() => tr("sale.section_payment"), {},
          field(
            "sale.discount",
            segmented(
              ["none", "percent", "amount"].map((k) => [k, () => tr("sale.type_" + k)]),
              { value: () => data.dtype, onChange: (k) => { data.dtype = k; data.dtext = ""; }, label: () => tr("sale.discount"), className: "is-full" },
            ),
            () => (data.dtype === "none" ? "" : discountInput()),
            () => (discountError() ? t.small({ className: "txt-danger", role: "alert" }, discountError()) : ""),
          ),
          optionalField(
            "sale.receipt",
            fileInput,
            receipt,
            () => (data.fileError ? t.small({ className: "txt-danger", role: "alert" }, data.fileError) : ""),
          ),
          t.div(
            { className: "ps-totals" },
            t.div({}, t.span({}, () => tr("sale.subtotal")), t.span({ className: "ps-num" }, () => money(totals().subtotal))),
            () => (totals().discount ? t.div({}, t.span({}, () => tr("sale.discount_amount")), t.span({ className: "ps-num", dir: "ltr" }, () => "−" + money(totals().discount))) : ""),
            t.div({ className: "ps-total" }, t.span({}, () => tr("sale.total")), t.strong({ className: "ps-num" }, () => moneyText(money(totals().total), data.currency))),
          ),
          errorBox(() => data.error),
          () => (data.last ? t.p({ className: "ps-note" }, icon("ri-check-line"), t.span({}, data.last)) : "")),
        t.div(
          { className: "ps-actions" },
          t.button({ type: "submit", className: () => "btn lg" + (data.saving ? " loading" : ""), disabled: () => !canSave() }, icon("ri-check-line"), t.span({ className: "txt" }, () => tr("sale.submit") + (data.lines.length && !totals().error ? " · " + money(totals().total) : ""))),
        )),
    );
  }

  init();
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader("nav.sale"),
      () => (can.sell ? form() : notAllowed()),
    ),
  );
}
