// A modal panel: a bottom sheet on phones, a centered dialog on bigger screens.
//
//   const close = openSheet({ title: () => "Scan", body: (close) => node, onClose, className });
//
// Built on <dialog> (focus trap, Esc to close, top layer). Tapping the backdrop closes it.
import { tr } from "./i18n.js";

// On touch screens an open sheet adds a history step, so the phone's Back button closes the sheet
// instead of leaving the page, as in a native app.
const backCloses = () => !!globalThis.matchMedia?.("(pointer: coarse)").matches && typeof history !== "undefined";

export function openSheet({ title, body, onClose, className = "" }) {
  let closed = false;
  let dlg;
  let pushed = false;
  const onPop = () => { pushed = false; close(); };
  // close(event?): when called from a click on an in-app link, the link is followed after the
  // history step is taken back, so Back later returns to this page and not to a closed sheet
  const close = (ev) => {
    if (closed) return;
    closed = true;
    window.removeEventListener("popstate", onPop);
    try { onClose?.(); } catch (err) { console.warn(err); }
    if (dlg.open) dlg.close();
    dlg.remove();
    if (pushed) {
      pushed = false;
      const href = ev?.currentTarget?.getAttribute?.("href");
      if (href && href.startsWith("#") && !ev.defaultPrevented) {
        ev.preventDefault();
        window.addEventListener("popstate", () => { window.location.hash = href; }, { once: true });
      }
      history.back();
    }
  };
  const head = t.div(
      { className: "ps-sheet-head" },
      t.span({ className: "ps-sheet-grip", ariaHidden: true }),
      t.h6({ className: "ps-sheet-title" }, title),
      t.button({ type: "button", className: "btn sm transparent circle ps-sheet-close", title: () => tr("common.close"), "aria-label": () => tr("common.close"), onclick: () => close() }, t.i({ className: "ri-close-line", ariaHidden: true })),
  );
  dlg = t.dialog({ className: "ps-sheet " + className, "aria-label": title }, head, t.div({ className: "ps-sheet-body" }, body(close)));
  dragToClose(dlg, head, close);
  dlg.addEventListener("close", () => close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
  document.body.appendChild(dlg);
  dlg.showModal();
  if (backCloses()) {
    history.pushState({ psSheet: true }, "");
    pushed = true;
    window.addEventListener("popstate", onPop);
  }
  return close;
}

// Phones: drag the sheet down by its top bar to close it, like a native bottom sheet.
export function dragDecision(dy, height) {
  return dy > Math.min(120, height * 0.25) ? "close" : "settle";
}

function dragToClose(dlg, head, close) {
  let y0 = null;
  let dy = 0;
  let id = null;
  head.addEventListener("pointerdown", (e) => {
    if (!globalThis.matchMedia?.("(max-width: 640px)").matches || e.button > 0 || e.target.closest("button")) return;
    y0 = e.clientY;
    dy = 0;
    id = e.pointerId;
    head.setPointerCapture?.(id);
    dlg.classList.add("is-dragging");
  });
  head.addEventListener("pointermove", (e) => {
    if (y0 === null || e.pointerId !== id) return;
    dy = Math.max(0, e.clientY - y0);
    dlg.style.transform = dy ? `translateY(${dy}px)` : "";
  });
  const end = () => {
    if (y0 === null) return;
    y0 = null;
    dlg.classList.remove("is-dragging");
    if (dragDecision(dy, dlg.offsetHeight) === "close") {
      close();
      return;
    }
    dlg.classList.add("is-settling");
    dlg.style.transform = "";
    setTimeout(() => dlg.classList.remove("is-settling"), 220);
  };
  head.addEventListener("pointerup", end);
  head.addEventListener("pointercancel", end);
}
