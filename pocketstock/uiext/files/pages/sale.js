import { tr, errorText } from "../lib/i18n.js";
import { pageHeader } from "../lib/ui.js";
import { postMultipart } from "../lib/api.js";
import { can, currentHub } from "../lib/nav.js";
import { linePicker } from "../lib/linePicker.js";
import { loadHubs, field, optionalField } from "../lib/historyView.js";
import { computeTotals, formatMoney, parseMoney } from "../lib/money.js";
import { optionalPhone, receiptProblem, RECEIPT_TYPES, discountValue } from "../lib/salelogic.js";
import { prepareReceipt } from "../lib/receiptImage.js";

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
    for (const l of data.priced) prices[l.variant] = l.price;
    const v = dvalue();
    if (v === null) return { ...computeTotals(data.priced, prices, "none", 0, data.maxPct), error: "invalid_input" };
    return computeTotals(data.priced, prices, data.dtype, v, data.maxPct);
  }
  const discountError = () => {
    const e = totals().error;
    if (!e) return "";
    return e === "discount_too_high" ? tr("err.discount_too_high", { max_percent: data.maxPct }) : tr("err.invalid_input");
  };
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
  function resetForm() {
    data.name = "";
    data.phone = "";
    fileSeq++;
    data.fileBusy = false;
    data.file = null;
    data.fileError = "";
    clearPreview();
    if (fileInput) fileInput.value = "";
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
        hub: data.hub, client_name: data.name.trim(), client_phone: data.phone.trim(), lines: data.lines,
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

  const hubField = () =>
    isAdmin()
      ? field("stock.hub", t.select({ onchange: (e) => { data.hub = e.target.value; picker.setHub(data.hub); } }, () => active().map((h) => t.option({ value: h.id, selected: () => data.hub === h.id }, h.name))))
      : t.p({ className: "txt-hint" }, () => tr("stockin.into", { hub: hubName() }));

  const discountInput = () =>
    t.input({
      type: "text", inputMode: () => (data.dtype === "amount" ? "decimal" : "numeric"), disabled: () => data.dtype === "none",
      "aria-label": () => tr("sale.discount_value"),
      placeholder: () => (data.dtype === "percent" ? "%" : data.dtype === "amount" ? data.currency : ""),
      value: () => data.dtext, oninput: (e) => (data.dtext = e.target.value),
    });

  // no `capture`: phones offer the camera or the gallery (e.g. a payment screenshot)
  fileInput = t.input({ type: "file", className: "ps-file-hidden", accept: RECEIPT_TYPES.join(","), onchange: onFile });
  function removePhoto() {
    fileSeq++;
    data.fileBusy = false;
    data.file = null;
    data.fileError = "";
    clearPreview();
    if (fileInput) fileInput.value = "";
  }
  const section = (icon, key) => t.div({ className: "ps-section-title" }, t.i({ className: icon, ariaHidden: true }), t.span({}, () => tr(key)));

  function form() {
    return t.form(
      { className: "ps-form", onsubmit: (e) => { e.preventDefault(); submit(); } },
      hubField,
      section("ri-shopping-basket-2-line", "sale.section_items"),
      picker,
      section("ri-user-3-line", "sale.section_client"),
      t.div({ className: "ps-row2" },
      optionalField("sale.client_name", t.input({ type: "text", autocomplete: "off", value: () => data.name, oninput: (e) => (data.name = e.target.value) })),
      optionalField(
        "sale.client_phone",
        t.input({ type: "tel", autocomplete: "off", className: () => (data.phone && !phoneOk() ? "invalid" : ""), value: () => data.phone, oninput: (e) => (data.phone = e.target.value) }),
        () => (data.phone && !phoneOk() ? t.small({ className: "txt-danger" }, tr("sale.err_phone")) : ""),
      )),
      optionalField(
        "sale.receipt",
        fileInput,
        () => (data.preview
          ? t.div({ className: "ps-photo" },
              t.img({ className: "ps-receipt-preview", src: data.preview, alt: () => tr("sale.receipt") }),
              t.button({ type: "button", className: "btn sm transparent danger", onclick: removePhoto }, t.i({ className: "ri-delete-bin-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("sale.remove_photo"))))
          : t.button({ type: "button", className: () => "ps-photo-pick" + (data.fileBusy ? " is-busy" : ""), disabled: () => data.fileBusy, onclick: () => fileInput.click() },
              t.i({ className: () => (data.fileBusy ? "ri-loader-4-line" : "ri-camera-line"), ariaHidden: true }),
              t.span({}, () => tr(data.fileBusy ? "sale.receipt_processing" : "sale.add_photo")))),
        () => (data.fileError ? t.small({ className: "txt-danger", role: "alert" }, data.fileError) : ""),
      ),
      section("ri-wallet-3-line", "sale.section_payment"),
      field(
        "sale.discount",
        t.div(
          { className: "ps-discount" },
          t.select(
            { "aria-label": () => tr("sale.discount"), onchange: (e) => { data.dtype = e.target.value; data.dtext = ""; } },
            ["none", "percent", "amount"].map((k) => t.option({ value: k, selected: () => data.dtype === k }, () => tr("sale.discount_" + k))),
          ),
          discountInput(),
        ),
        () => (data.dtype === "percent" ? t.small({ className: "txt-hint" }, tr("sale.max_discount", { max_percent: data.maxPct })) : ""),
        () => (discountError() ? t.small({ className: "txt-danger", role: "alert" }, discountError()) : ""),
      ),
      t.div(
        { className: "ps-totals" },
        t.div({}, t.span({}, () => tr("sale.subtotal")), t.span({ className: "ps-num" }, () => money(totals().subtotal))),
        () => (totals().discount ? t.div({}, t.span({}, () => tr("sale.discount_amount")), t.span({ className: "ps-num", dir: "ltr" }, () => "-" + money(totals().discount))) : ""),
        t.div({ className: "ps-total" }, t.strong({}, () => tr("sale.total")), t.strong({ className: "ps-num" }, () => money(totals().total))),
      ),
      () => (data.error ? t.div({ className: "alert danger ps-error", role: "alert" }, data.error) : ""),
      () => (data.last ? t.p({ className: "txt-hint" }, data.last) : ""),
      t.div(
        { className: "ps-actions" },
        t.button({ type: "submit", className: () => "btn expanded-sm" + (data.saving ? " loading" : ""), disabled: () => !canSave() }, t.i({ className: "ri-check-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("sale.submit") + (data.lines.length && !totals().error ? " · " + money(totals().total) : ""))),
      ),
    );
  }

  init();
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader("nav.sale"),
      () => (can.sell ? form() : t.p({ className: "txt-hint" }, () => tr("common.not_allowed"))),
    ),
  );
}
