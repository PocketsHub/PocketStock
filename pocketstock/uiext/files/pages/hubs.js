import { tr, trn, errorText } from "../lib/i18n.js";
import { activeBadge, badge, emptyState, errorBox, icon, isPhone, loadingRow, notAllowed, pageHeader, toggle } from "../lib/ui.js";
import { drawer, innerScreen } from "../lib/sheet.js";
import { can } from "../lib/nav.js";
import { field } from "../lib/historyView.js";

export function pageHubs() {
  app.store.title = tr("app.name");
  const data = store({ loading: true, items: [], units: null, staff: null, mode: "list", id: "", isNew: true, type: "secondary", name: "", active: true, saving: false, error: "" });

  async function load() {
    data.loading = true;
    try {
      data.items = await app.pb.collection("hubs").getFullList({ sort: "name", requestKey: null });
    } catch (err) {
      if (!err.isAbort) app.toasts.error(errorText(err));
    }
    data.loading = false;
    loadCounts();
  }
  // units and people of each hub: extra information, the page works without it
  async function loadCounts() {
    try {
      const [stock, staff] = await Promise.all([
        app.pb.collection("stock").getFullList({ fields: "hub,quantity", requestKey: null }),
        app.pb.collection("staff").getFullList({ filter: "active = true", fields: "hub", requestKey: null }),
      ]);
      const units = {};
      const people = {};
      for (const s of stock) units[s.hub] = (units[s.hub] || 0) + (s.quantity || 0);
      for (const p of staff) people[p.hub] = (people[p.hub] || 0) + 1;
      Object.assign(data, { units, staff: people });
    } catch (_) { /* the counts stay hidden */ }
  }

  const back = () => { data.mode = "list"; };
  const screen = innerScreen({ isOpen: () => data.mode === "form", onBack: back, over: () => !isPhone() });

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


  const typeText = (h) => tr(h.type === "main" ? "hubs.main" : "hubs.secondary");
  const units = (h) => (data.units ? trn("common.units", data.units[h.id] || 0) : "");

  const phoneList = () => t.ul({ className: "ps-rows is-card" }, data.items.map((h) => t.li({ rid: h.id },
    t.button({ type: "button", className: "ps-row", onclick: () => openForm(h) },
      t.span({ className: "ps-thumb tone-" + (h.type === "main" ? "lime" : "stone") }, icon("ri-store-2-line")),
      t.span({ className: "ps-row-main" }, t.strong({}, h.name), t.span({ className: "ps-row-sub" }, () => [typeText(h), units(h)].filter(Boolean).join(" · "))),
      h.active ? "" : badge(() => tr("common.inactive")),
      icon("ri-arrow-right-s-line ps-row-more")))));

  const card = (h) => t.article({ rid: h.id, className: "ps-panel ps-hub" + (h.active ? "" : " is-off") },
    t.div({ className: "ps-hub-head" },
      t.span({ className: "ps-thumb tone-" + (h.type === "main" ? "lime" : "stone") }, icon("ri-store-2-line")),
      t.div({ className: "ps-row-main" }, t.h2({}, h.name), t.span({ className: "ps-row-sub" }, () => typeText(h))),
      activeBadge(h.active)),
    t.dl({ className: "ps-hub-facts" },
      t.div({}, t.dt({}, () => tr("home.units")), t.dd({ className: "ps-num" }, () => (data.units ? String(data.units[h.id] || 0) : "–"))),
      t.div({}, t.dt({}, () => tr("nav.staff")), t.dd({ className: "ps-num" }, () => (data.staff ? String(data.staff[h.id] || 0) : "–")))),
    t.div({ className: "ps-hub-actions" },
      t.button({ type: "button", className: "btn sm ps-line-btn", onclick: () => openForm(h) }, icon("ri-pencil-line"), t.span({ className: "txt" }, () => tr("common.edit"))),
      // the main hub always stays active (the server refuses to turn it off)
      h.type === "main" && h.active ? "" : t.button({ type: "button", className: "btn sm transparent" + (h.active ? " danger" : ""), onclick: () => toggleActive(h) }, t.span({ className: "txt" }, () => tr(h.active ? "hubs.deactivate" : "hubs.activate")))));

  function listView() {
    if (!data.items.length) return data.loading ? loadingRow() : emptyState("ri-store-2-line", "hubs.empty");
    return isPhone() ? phoneList() : t.div({ className: "ps-hubs" }, data.items.map(card));
  }

  const formTitle = () => (data.isNew ? tr("hubs.new") : data.name.trim() || tr("nav.hubs"));
  const formView = () => drawer({
    title: formTitle,
    desc: () => typeText(data),
    onClose: back,
    onSubmit: save,
    body: [
      errorBox(() => data.error),
      field("hubs.name", t.input({ type: "text", required: true, "aria-label": () => tr("hubs.name"), value: () => data.name, oninput: (e) => (data.name = e.target.value) })),
      toggle({ id: "ps-hub-active", checked: () => data.active, onChange: (on) => (data.active = on), label: () => tr("common.active"), hint: () => tr("hubs.active_hint") }),
    ],
    foot: [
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
        "nav.hubs",
        {
          back: () => (inForm() && isPhone() ? back : null),
          title: () => (inForm() && isPhone() ? formTitle() : ""),
          sub: () => (inForm() && isPhone() ? typeText(data) : ""),
        },
        () => (can.manageAdmin && !(inForm() && isPhone()) ? t.button({ type: "button", className: "btn", title: () => tr("hubs.new"), onclick: () => openForm(null) }, icon("ri-add-line"), t.span({ className: "txt" }, () => tr("hubs.new"))) : ""),
      ),
      body(),
    ),
  );
}
