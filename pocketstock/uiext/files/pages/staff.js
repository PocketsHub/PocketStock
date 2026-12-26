import { tr, errorText, getLang } from "../lib/i18n.js";
import { pageHeader } from "../lib/ui.js";
import { innerScreen } from "../lib/sheet.js";
import { can, loadHub } from "../lib/nav.js";
import { field, loadHubs } from "../lib/historyView.js";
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

  const screen = innerScreen({ isOpen: () => data.mode === "form", onBack: () => { data.mode = "list"; } });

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

  const roleText = (s) => (s.roles || []).map((r) => tr("role." + r)).join(", ");

  function listView() {
    return t.div(
      { className: "ps-table-wrap" },
      () => (data.loading && !data.items.length ? t.p({ className: "txt-hint" }, () => tr("common.loading")) : ""),
      () =>
        data.items.length
          ? t.table(
              { className: "table ps-table ps-cards" },
              t.thead({}, t.tr({}, t.th({}, () => tr("staff.name")), t.th({}, () => tr("staff.username")), t.th({}, () => tr("staff.roles")), t.th({}, () => tr("staff.hub")), t.th({}, () => tr("hubs.status")), t.th({}))),
              t.tbody(
                {},
                data.items.map((s) =>
                  t.tr(
                    { rid: s.id, className: s.active ? "" : "faded" },
                    t.td({ className: "ps-cell-title" }, s.name),
                    t.td({ className: "txt-code", "html-data-label": () => tr("staff.username") }, s.username),
                    t.td({ "html-data-label": () => tr("staff.roles") }, () => roleText(s)),
                    t.td({ "html-data-label": () => tr("staff.hub") }, hubName(s.hub) || "-"),
                    t.td({ "html-data-label": () => tr("hubs.status") }, () => (s.active ? tr("common.active") : tr("common.inactive"))),
                    t.td({ className: "ps-cell-actions" }, t.button({ type: "button", className: "btn sm transparent circle", title: () => tr("common.edit"), onclick: () => openForm(s) }, t.i({ className: "ri-edit-line" }))),
                  ),
                ),
              ),
            )
          : "",
    );
  }

  const check = (id, label, checked, onchange) =>
    t.div({ className: "field" }, t.input({ id, type: "checkbox", className: "switch", checked, onchange }), t.label({ htmlFor: id }, label));

  function formView() {
    return t.form(
      { className: "ps-form", autocomplete: "off", onsubmit: (e) => { e.preventDefault(); save(); } },
      field("staff.name", t.input({ type: "text", required: true, value: () => data.name, oninput: (e) => (data.name = e.target.value) })),
      field("staff.username", t.input({ type: "text", required: true, autocapitalize: "none", value: () => data.username, oninput: (e) => (data.username = e.target.value) })),
      field("staff.email", t.input({ type: "email", value: () => data.email, oninput: (e) => (data.email = e.target.value) })),
      () => (data.isNew ? "" : check("ps-st-reset", () => tr("staff.reset_password"), () => data.resetPassword, (e) => (data.resetPassword = e.target.checked))),
      () =>
        data.isNew || data.resetPassword
          ? t.div(
              {},
              field("staff.password", t.input({ type: "password", autocomplete: "new-password", value: () => data.password, oninput: (e) => (data.password = e.target.value) })),
              field("staff.password_confirm", t.input({ type: "password", autocomplete: "new-password", value: () => data.passwordConfirm, oninput: (e) => (data.passwordConfirm = e.target.value) })),
            )
          : "",
      t.div(
        { className: "ps-roles" },
        t.h6({}, () => tr("staff.roles")),
        ROLES.map((r) => check("ps-role-" + r, () => tr("role." + r), () => data.roles.includes(r), (e) => toggleRole(r, e.target.checked))),
      ),
      field(
        "staff.hub",
        t.select(
          { value: () => data.hub, onchange: (e) => (data.hub = e.target.value) },
          () => [
            t.option({ value: "", selected: () => data.hub === "" }, () => tr("staff.no_hub")),
            ...data.hubs.map((h) => t.option({ value: h.id, selected: () => data.hub === h.id }, h.name + (h.active ? "" : " (" + tr("common.inactive") + ")"))),
          ],
        ),
      ),
      field(
        "staff.language",
        t.select({ value: () => data.language, onchange: (e) => (data.language = e.target.value) }, [
          t.option({ value: "ar", selected: () => data.language === "ar" }, "العربية"),
          t.option({ value: "en", selected: () => data.language === "en" }, "English"),
        ]),
      ),
      check("ps-st-active", () => tr("common.active"), () => data.active, (e) => (data.active = e.target.checked)),
      () => (data.error ? t.div({ className: "alert danger ps-error", role: "alert" }, data.error) : ""),
      t.div(
        { className: "ps-actions" },
        () => (data.isNew || isSelf() ? "" : t.button({ type: "button", className: "btn transparent danger", disabled: () => data.saving, onclick: askDelete }, t.i({ className: "ri-delete-bin-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("staff.delete")))),
        t.button({ type: "button", className: "btn transparent", onclick: () => { data.mode = "list"; } }, () => tr("common.cancel")),
        t.button({ type: "submit", className: () => "btn expanded-sm" + (data.saving ? " loading" : ""), disabled: () => data.saving }, t.i({ className: "ri-save-3-line", ariaHidden: true }), t.span({ className: "txt" }, () => tr("common.save"))),
      ),
    );
  }

  function body() {
    if (!can.manageAdmin) return t.p({ className: "txt-hint" }, () => tr("common.not_allowed"));
    load();
    return t.div({}, () => (data.mode === "form" ? formView() : listView()));
  }

  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      pageHeader(
        "nav.staff",
        { back: () => (data.mode === "form" ? () => { data.mode = "list"; } : null) },
        () => (can.manageAdmin && data.mode === "list" ? t.button({ type: "button", className: "btn sm", onclick: () => openForm(null) }, t.i({ className: "ri-add-line" }), t.span({ className: "txt" }, () => tr("staff.new"))) : ""),
      ),
      body(),
    ),
  );
}
