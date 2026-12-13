import { tr } from "../lib/i18n.js";
import { currentHub } from "../lib/nav.js";

function name() {
  const r = app.store.superuser;
  return r?.name || r?.username || r?.email || "";
}

export function pageHome() {
  app.store.title = tr("app.name");
  return t.div(
    { className: "page ps-page" },
    t.div(
      { className: "page-content" },
      t.header({ className: "page-header" }, t.h5({}, () => tr("nav.stock"))),
      t.div(
        { className: "ps-card" },
        t.p({ className: "txt-lg" }, () => tr("home.welcome", { name: name() })),
        t.p({ className: "txt-hint" }, () => (currentHub() ? tr("home.hub", { hub: currentHub().name }) : "")),
      ),
    ),
  );
}

// Placeholder used by pages that later tasks implement.
export function pageSoon(navKey) {
  return () => {
    app.store.title = tr("app.name");
    return t.div(
      { className: "page ps-page" },
      t.div(
        { className: "page-content" },
        t.header({ className: "page-header" }, t.h5({}, () => tr(navKey))),
        t.p({ className: "ps-soon" }, () => tr("soon.title") + " - " + tr("soon.text")),
      ),
    );
  };
}
