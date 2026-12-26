import { tr, errorText } from "../lib/i18n.js";
import { pageHeader } from "../lib/ui.js";
import { innerScreen } from "../lib/sheet.js";
import { can } from "../lib/nav.js";
import { field } from "../lib/historyView.js";

export function pageHubs() {
  app.store.title = tr("app.name");
  const data = store({ loading: true, items: [], mode: "list", id: "", isNew: true, type: "secondary", name: "", active: true, saving: false, error: "" });

  async function load() {
    data.loading = true;
    try {
      data.items = await app.pb.collection("hubs").getFullList({ sort: "name", requestKey: null });
    } catch (err) {
      if (!err.isAbort) app.toasts.error(errorText(err));
    }
    data.loading = false;
  }

  const screen = innerScreen({ isOpen: () => data.mode === "form", onBack: () => { data.mode = "list"; } });

  // each opened form gets a number, so a save that answers late only touches the form it came from
  let formSeq = 0;
  function openForm(h) {
    formSeq++;
    data.error = "";
    data.saving = false;
    if (!h) Object.assign(data, { mode: "form", id: "", isNew: true, type: "secondary", name: "", active: true });
    else Object.assign(data, { mode: "form", id: h.id, isNew: false, type: h.type, name: h.name, active: h.active });
  }

  async function save() {
    if (data.saving) return;
    data.error = "";
    const name = data.name.trim();
    if (!name) {
      data.error = tr("hubs.err_name");
      return;
    }
    data.saving = true;
    const seq = formSeq;
    const here = () => screen.alive() && seq === formSeq && data.mode === "form";
    try {
      // type is never sent: new hubs are secondary (the server default for new hubs from the UI), existing ones keep theirs
      if (data.isNew) await app.pb.collection("hubs").create({ name, type: "secondary", active: data.active });
      else await app.pb.collection("hubs").update(data.id, { name, active: data.active });
      app.toasts.success(tr("hubs.saved"));
      if (here()) data.mode = "list";
      load();
    } catch (err) {
      if (here()) data.error = errorText(err);
      else app.toasts.error(errorText(err));
    }
    if (seq === formSeq) data.saving = false;
  }

  async function toggleActive(h) {
    try {
      await app.pb.collection("hubs").update(h.id, { active: !h.active });
      load();
    } catch (err) {
      app.toasts.error(errorText(err));
    }
  }


  function listView() {
    return t.div(
      { className: "ps-table-wrap" },
      () => (data.loading && !data.items.length ? t.p({ className: "txt-hint" }, () => tr("common.loading")) : ""),
      () =>
        data.items.length
          ? t.table(
              { className: "table ps-table ps-cards" },
              t.thead({}, t.tr({}, t.th({}, () => tr("hubs.name")), t.th({}, () => tr("hubs.type")), t.th({}, () => tr("hubs.status")), t.th({}))),
              t.tbody(
                {},
                data.items.map((h) =>
                  t.tr(
                    { rid: h.id, className: h.active ? "" : "faded" },
                    t.td({ className: "ps-cell-title" }, h.name),
                    t.td({ "html-data-label": () => tr("hubs.type") }, () => (h.type === "main" ? tr("hubs.main") : tr("hubs.secondary"))),
                    t.td({ "html-data-label": () => tr("hubs.status") }, () => (h.active ? tr("common.active") : tr("common.inactive"))),
                    t.td(
                      { className: "ps-cell-actions" },
                      t.button({ type: "button", className: "btn sm transparent circle", title: () => tr("common.edit"), onclick: () => openForm(h) }, t.i({ className: "ri-edit-line" })),
                      t.button(
                        { type: "button", className: "btn sm transparent circle", title: () => (h.active ? tr("hubs.deactivate") : tr("hubs.activate")), onclick: () => toggleActive(h) },
                        t.i({ className: h.active ? "ri-pause-circle-line" : "ri-play-circle-line" }),
                      ),
                    ),
                  ),
                ),
              ),
            )
          : "",
    );
  }

  function formView() {
    return t.form(
      { className: "ps-form", onsubmit: (e) => { e.preventDefault(); save(); } },
      field("hubs.name", t.input({ type: "text", required: true, value: () => data.name, oninput: (e) => (data.name = e.target.value) })),
      t.p({ className: "txt-hint" }, () => tr("hubs.type") + ": " + (data.type === "main" ? tr("hubs.main") : tr("hubs.secondary"))),
      t.div(
        { className: "field" },
        t.input({ id: "ps-hub-active", type: "checkbox", className: "switch", checked: () => data.active, onchange: (e) => (data.active = e.target.checked) }),
        t.label({ htmlFor: "ps-hub-active" }, () => tr("common.active")),
      ),
      () => (data.error ? t.div({ className: "alert danger ps-error", role: "alert" }, data.error) : ""),
      t.div(
        { className: "ps-actions" },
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
        "nav.hubs",
        { back: () => (data.mode === "form" ? () => { data.mode = "list"; } : null) },
        () => (can.manageAdmin && data.mode === "list" ? t.button({ type: "button", className: "btn sm", onclick: () => openForm(null) }, t.i({ className: "ri-add-line" }), t.span({ className: "txt" }, () => tr("hubs.new"))) : ""),
      ),
      body(),
    ),
  );
}
