import { tr, errorText, getLang } from "../lib/i18n.js";
import { activeBadge, avatar, badge, errorBox, icon, isPhone, loadingRow, notAllowed, pageHeader, toggle } from "../lib/ui.js";
import { drawer, innerScreen } from "../lib/sheet.js";
import { can, loadHub } from "../lib/nav.js";
import { field, optionalField, loadHubs } from "../lib/historyView.js";
import { validateStaff } from "../lib/adminlogic.js";

const ROLES = ["admin", "stock_keeper", "seller"];

export function pageStaff() {
  app.store.title = tr("app.name");
  const blank = { id: "", isNew: true, name: "", username: "", email: "", hub: "", roles: [], language: "ar", active: true, resetPassword: false, password: "", passwordConfirm: "" };
  const data = store({ loading: true, items: [], hubs: [], mode: "list", saving: false, error: "", ...blank });

  const hubName = (id) => data.hubs.find((h) => h.id === id)?.name || "";

  async function load() {
    data.loading = true;
    try {
      data.hubs = await loadHubs();
      data.items = await app.pb.collection("staff").getFullList({ sort: "name", requestKey: null });
    } catch (err) {
      if (!err.isAbort) app.toasts.error(errorText(err));
    }
    data.loading = false;
  }

  const back = () => { data.mode = "list"; };
  const screen = innerScreen({ isOpen: () => data.mode === "form", onBack: back, over: () => !isPhone() });

  // each opened form gets a number, so a save that answers late only touches the form it came from
  let formSeq = 0;
  function openForm(s) {
    formSeq++;
    data.error = "";
    data.saving = false;
    if (!s) Object.assign(data, blank, { mode: "form", language: getLang(), roles: [] }); // no role pre-ticked
    else
      Object.assign(data, blank, {
        mode: "form", id: s.id, isNew: false, name: s.name || "", username: s.username || "", email: s.email || "", hub: s.hub || "",
        roles: [...(s.roles || [])], language: s.language || "ar", active: s.active,
      });
  }

  function toggleRole(role, on) {
    data.roles = on ? [...data.roles.filter((r) => r !== role), role] : data.roles.filter((r) => r !== role);
  }

  async function save() {
    if (data.saving) return;
    data.error = "";
    const problem = validateStaff({ ...data, roles: [...data.roles] });
    if (problem) {
      data.error = tr(problem);
      return;
    }
    const body = {
      name: data.name.trim(), username: data.username.trim(), hub: data.hub, roles: [...data.roles], language: data.language, active: data.active,
    };
    if (data.email.trim() || !data.isNew) body.email = data.email.trim();
    const pw = data.isNew || data.resetPassword;
    if (pw) Object.assign(body, { password: data.password, passwordConfirm: data.passwordConfirm });
    data.saving = true;
    const seq = formSeq;
    const here = () => screen.alive() && seq === formSeq && data.mode === "form";
    try {
      const col = app.pb.collection("staff");
      const self = !data.isNew && app.pb.authStore.record?.id === data.id;
      const saved = data.isNew ? await col.create(body) : await col.update(data.id, body);
      app.toasts.success(tr("staff.saved"));
      if (self) {
        if (pw) {
          app.pb.authStore.clear(); // changing your own password invalidates the session
          return;
        }
        const fresh = await col.getOne(saved.id);
        app.store.superuser = fresh; // so the nav follows the new roles/hub
        loadHub();
      }
      if (here()) data.mode = "list";
      load();
    } catch (err) {
      if (here()) data.error = errorText(err);
      else app.toasts.error(errorText(err));
    }
    if (seq === formSeq) data.saving = false;
  }

  // Staff with recorded history cannot be deleted (the server answers staff_in_use): they are deactivated.
  function askDelete() {
    const id = data.id;
    const name = data.name || data.username;
    app.modals.confirm(
      tr("staff.confirm_delete", { name }),
      async () => {
        data.error = "";
        try {
          await app.pb.collection("staff").delete(id);
          app.toasts.success(tr("staff.deleted"));
          if (data.mode === "form" && data.id === id) data.mode = "list";
          load();
        } catch (err) {
          if (data.mode === "form" && data.id === id) data.error = errorText(err);
          else app.toasts.error(errorText(err));
        }
      },
      null,
      { yesButton: tr("staff.delete"), noButton: tr("common.cancel") },
    );
  }
  const isSelf = () => app.pb.authStore.record?.id === data.id;

  const roleText = (s) => (s.roles || []).map((r) => tr("role." + r)).join(tr("common.comma") + " ");
  const TONE = { admin: "lime", seller: "info", stock_keeper: "" };

  const phoneList = () => t.ul({ className: "ps-rows is-card" }, data.items.map((s) => t.li({ rid: s.id },
    t.button({ type: "button", className: "ps-row", onclick: () => openForm(s) },
      avatar(s.name || s.username, "is-large"),
      t.span({ className: "ps-row-main" }, t.strong({}, s.name), t.span({ className: "ps-row-sub" }, () => [roleText(s), hubName(s.hub)].filter(Boolean).join(" · "))),
      s.active ? "" : badge(() => tr("common.inactive")),
      icon("ri-arrow-right-s-line ps-row-more")))));

  const table = () => t.div({ className: "ps-table-wrap is-framed" }, t.table(
    { className: "ps-table is-clickable" },
    t.thead({}, t.tr({}, ["staff.name", "staff.roles", "staff.hub", "hubs.status"].map((k) => t.th({}, () => tr(k))), t.th({}))),
    t.tbody({}, data.items.map((s) => t.tr({ rid: s.id, onclick: () => openForm(s) },
      t.td({ className: "ps-cell-title" }, t.span({ className: "ps-item" }, avatar(s.name || s.username, "is-large"), t.span({ className: "ps-row-main" }, t.strong({}, s.name), t.span({ className: "ps-row-sub" }, s.username)))),
      t.td({}, t.span({ className: "ps-badges" }, () => (s.roles || []).map((r) => badge(tr("role." + r), TONE[r])))),
      t.td({}, hubName(s.hub) || t.span({ className: "ps-quiet" }, () => tr("staff.no_hub"))),
      t.td({}, activeBadge(s.active)),
      t.td({ className: "ps-cell-actions" }, t.button({ type: "button", className: "ps-round is-plain", title: () => tr("common.edit"), "aria-label": () => tr("common.edit"), onclick: (e) => { e.stopPropagation(); openForm(s); } }, icon("ri-pencil-line"))))))));

  function listView() {
    if (!data.items.length) return data.loading ? loadingRow() : "";
    return isPhone() ? phoneList() : table();
  }

  const input = (key, get, set, extra = {}) => t.input({ type: "text", "aria-label": () => tr(key), value: get, oninput: (e) => set(e.target.value), ...extra });
  const formTitle = () => (data.isNew ? tr("staff.new") : data.name.trim() || data.username);

  const formView = () => drawer({
    title: formTitle,
    desc: () => (data.isNew ? tr("staff.new_hint") : data.username),
    onClose: back,
    onSubmit: save,
    body: [
      errorBox(() => data.error),
      field("staff.name", input("staff.name", () => data.name, (v) => (data.name = v), { required: true })),
      field("staff.username", input("staff.username", () => data.username, (v) => (data.username = v), { required: true, autocapitalize: "none", dir: "ltr" })),
      optionalField("staff.email", input("staff.email", () => data.email, (v) => (data.email = v), { type: "email", dir: "ltr" })),
      () => (data.isNew ? "" : toggle({ id: "ps-st-reset", checked: () => data.resetPassword, onChange: (on) => (data.resetPassword = on), label: () => tr("staff.reset_password") })),
      () => (data.isNew || data.resetPassword
        ? t.div({ className: "ps-row2" },
            field("staff.password", input("staff.password", () => data.password, (v) => (data.password = v), { type: "password", autocomplete: "new-password" })),
            field("staff.password_confirm", input("staff.password_confirm", () => data.passwordConfirm, (v) => (data.passwordConfirm = v), { type: "password", autocomplete: "new-password" })))
        : ""),
      t.fieldset({ className: "ps-roles" },
        t.legend({}, () => tr("staff.roles")),
        ROLES.map((r) => t.label({ className: "ps-check" },
          t.input({ type: "checkbox", checked: () => data.roles.includes(r), onchange: (e) => toggleRole(r, e.target.checked) }),
          t.span({ className: "ps-toggle-text" }, t.span({}, () => tr("role." + r)), t.small({}, () => tr("role." + r + "_hint")))))),
      t.div({ className: "ps-row2" },
        field("staff.hub", t.select(
          { "aria-label": () => tr("staff.hub"), value: () => data.hub, onchange: (e) => (data.hub = e.target.value) },
          () => [
            t.option({ value: "", selected: () => data.hub === "" }, () => tr("staff.no_hub")),
            ...data.hubs.map((h) => t.option({ value: h.id, selected: () => data.hub === h.id }, h.name + (h.active ? "" : " (" + tr("common.inactive") + ")"))),
          ])),
        field("staff.language", t.select({ "aria-label": () => tr("staff.language"), value: () => data.language, onchange: (e) => (data.language = e.target.value) }, [
          t.option({ value: "ar", selected: () => data.language === "ar" }, "العربية"),
          t.option({ value: "en", selected: () => data.language === "en" }, "English"),
        ]))),
      toggle({ id: "ps-st-active", checked: () => data.active, onChange: (on) => (data.active = on), label: () => tr("common.active"), hint: () => tr("staff.active_hint") }),
    ],
    foot: [
      () => (data.isNew || isSelf() ? "" : t.button({ type: "button", className: "btn transparent danger ps-start", disabled: () => data.saving, onclick: askDelete }, icon("ri-delete-bin-line"), t.span({ className: "txt" }, () => tr("staff.delete")))),
      t.button({ type: "button", className: "btn ps-line-btn ps-wide-only", onclick: back }, t.span({ className: "txt" }, () => tr("common.cancel"))),
      t.button({ type: "submit", className: () => "btn" + (data.saving ? " loading" : ""), disabled: () => data.saving }, icon("ri-check-line"), t.span({ className: "txt" }, () => tr("common.save"))),
    ],
  });

  const inForm = () => data.mode === "form";
  function body() {
    if (!can.manageAdmin) return notAllowed();
    load();
    return [
      t.div({ hidden: () => inForm() && isPhone(), inert: inForm }, () => listView()),
      () => (inForm() ? formView() : ""),
    ];
  }

  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader(
        "nav.staff",
        {
          back: () => (inForm() && isPhone() ? back : null),
          title: () => (inForm() && isPhone() ? formTitle() : ""),
          sub: () => (inForm() && isPhone() ? (data.isNew ? tr("staff.new_hint") : data.username) : ""),
        },
        () => (can.manageAdmin && !(inForm() && isPhone()) ? t.button({ type: "button", className: "btn", title: () => tr("staff.new"), onclick: () => openForm(null) }, icon("ri-add-line"), t.span({ className: "txt" }, () => tr("staff.new"))) : ""),
      ),
      body(),
    ),
  );
}
