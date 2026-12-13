// A modal panel: a bottom sheet on phones, a centered dialog on bigger screens.
//
//   const close = openSheet({ title: () => "Scan", body: (close) => node, onClose, className });
//
// Built on <dialog> (focus trap, Esc to close, top layer). Tapping the backdrop closes it.
import { tr } from "./i18n.js";

export function openSheet({ title, body, onClose, className = "" }) {
  let closed = false;
  let dlg;
  const close = () => {
    if (closed) return;
    closed = true;
    try { onClose?.(); } catch (err) { console.warn(err); }
    if (dlg.open) dlg.close();
    dlg.remove();
  };
  dlg = t.dialog(
    { className: "ps-sheet " + className, "aria-label": title },
    t.div(
      { className: "ps-sheet-head" },
      t.span({ className: "ps-sheet-grip", ariaHidden: true }),
      t.h6({ className: "ps-sheet-title" }, title),
      t.button({ type: "button", className: "btn sm transparent circle ps-sheet-close", title: () => tr("common.close"), onclick: close }, t.i({ className: "ri-close-line", ariaHidden: true })),
    ),
    t.div({ className: "ps-sheet-body" }, body(close)),
  );
  dlg.addEventListener("close", close);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
  document.body.appendChild(dlg);
  dlg.showModal();
  return close;
}
