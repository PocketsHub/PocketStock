// A modal panel: a bottom sheet on phones, a centered dialog on bigger screens (or a panel at the side
// of the screen with className "ps-side").
//
//   const close = openSheet({ title: () => "Scan", desc: () => "...", body: (close) => node, foot: (close) => node, onClose, className });
//
// Built on <dialog> (focus trap, Esc to close, top layer). Tapping the backdrop closes it.
import { tr } from "./i18n.js";

// On touch screens an open sheet adds a history step, so the phone's Back button closes the sheet
// instead of leaving the page, as in a native app.
const backCloses = () => !!globalThis.matchMedia?.("(pointer: coarse)").matches && typeof history !== "undefined";
const phoneMedia = () => !!globalThis.matchMedia?.("(max-width: 640px)").matches;
const phoneSheet = () => phoneMedia()
  && !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// a PocketBase dialog (such as a delete confirm) open on top: Back is for that dialog, which closes
// itself on any history change, so the sheet or form under it stays
const pbDialogOpen = () => !!document.querySelector('[data-modal-state="open"]');

// Sheets open now that took a history step. A step with no open sheet left behind (the page was
// reloaded, or the address changed while a sheet was open) is dropped as soon as it is reached,
// so Back never needs an extra press that does nothing.
let openSteps = 0;
let hooked = null;
const dropStaleStep = () => {
  if ((history.state?.psSheet || 0) > openSteps) history.back();
};
function watchStaleSteps() {
  if (typeof window === "undefined" || typeof history === "undefined" || hooked === window) return;
  hooked = window;
  openSteps = 0;
  window.addEventListener("popstate", dropStaleStep);
  dropStaleStep();
}
watchStaleSteps(); // at start: a reload keeps the step of a sheet that was open

export function openSheet({ title, desc, body, foot, onClose, className = "" }) {
  watchStaleSteps();
  let closed = false;
  let dlg;
  let pushed = false;
  // sheets can sit on top of each other: each one only answers Back while it is the top one
  const depth = (history.state?.psSheet || 0) + 1;
  const sheetHash = window.location.hash;
  const onPop = () => {
    if ((history.state?.psSheet || 0) >= depth) return;
    if (pbDialogOpen() && window.location.hash === sheetHash) {
      history.pushState({ ...(history.state || {}), psSheet: depth }, "");
      return;
    }
    pushed = false;
    openSteps--;
    close();
  };
  const onLeave = () => { if (window.location.hash !== sheetHash) close(); };
  // close(event?): when called from a click on an in-app link, the link is followed after the
  // history step is taken back, so Back later returns to this page and not to a closed sheet
  const close = (ev) => {
    if (closed) return;
    closed = true;
    window.removeEventListener("popstate", onPop);
    window.removeEventListener("hashchange", onLeave);
    if (pushed) openSteps--;
    try { onClose?.(); } catch (err) { console.warn(err); }
    const finish = () => {
      if (dlg.open) dlg.close();
      dlg.remove();
    };
    if (dlg.open && phoneSheet()) {
      dlg.classList.add("is-closing"); // slides down, like a native sheet
      setTimeout(finish, 200);
    } else {
      finish();
    }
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
    t.div({ className: "ps-sheet-titles" }, t.h2({ className: "ps-sheet-title" }, title), desc ? t.p({ className: "ps-sheet-desc" }, desc) : ""),
    t.button({ type: "button", className: "ps-round ps-sheet-close", title: () => tr("common.close"), "aria-label": () => tr("common.close"), onclick: () => close() }, t.i({ className: "ri-close-line", ariaHidden: true })),
  );
  dlg = t.dialog({ className: "ps-sheet " + className, "aria-label": title }, head, t.div({ className: "ps-sheet-body" }, body(close)),
    foot ? t.div({ className: "ps-sheet-foot" }, foot(close)) : "");
  dragToClose(dlg, head, close);
  dlg.addEventListener("close", () => close());
  dlg.addEventListener("cancel", (e) => { if (!closed) { e.preventDefault(); close(); } }); // Esc slides it down too
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
  document.body.appendChild(dlg);
  dlg.showModal();
  if (backCloses()) {
    history.pushState({ ...(history.state || {}), psSheet: depth }, "");
    pushed = true;
    openSteps++;
    window.addEventListener("popstate", onPop);
  } else if (typeof window !== "undefined") {
    window.addEventListener("hashchange", onLeave); // a mouse screen: another page opened under the sheet
  }
  return close;
}

// Phones: drag the sheet down by its top bar to close it, like a native bottom sheet. A far drag or a
// quick flick (px per ms) closes it; anything else springs back.
export function dragDecision(dy, height, speed = 0) {
  if (dy > Math.min(120, height * 0.25)) return "close";
  return speed > 0.5 && dy > 24 ? "close" : "settle";
}

function dragToClose(dlg, head, close) {
  let y0 = null;
  let dy = 0;
  let id = null;
  let lastY = 0;
  let lastT = 0;
  let speed = 0;
  head.addEventListener("pointerdown", (e) => {
    if (!globalThis.matchMedia?.("(max-width: 640px)").matches || e.button > 0 || e.target.closest("button")) return;
    y0 = lastY = e.clientY;
    lastT = e.timeStamp;
    dy = speed = 0;
    id = e.pointerId;
    head.setPointerCapture?.(id);
    dlg.classList.add("is-dragging");
  });
  head.addEventListener("pointermove", (e) => {
    if (y0 === null || e.pointerId !== id) return;
    dy = Math.max(0, e.clientY - y0);
    const dt = e.timeStamp - lastT;
    if (dt > 0) speed = (e.clientY - lastY) / dt;
    lastY = e.clientY;
    lastT = e.timeStamp;
    dlg.style.transform = dy ? `translateY(${dy}px)` : "";
  });
  const end = (e) => {
    if (y0 === null) return;
    y0 = null;
    dlg.classList.remove("is-dragging");
    if (e && e.timeStamp - lastT > 80) speed = 0; // held still before letting go: not a flick
    if (dragDecision(dy, dlg.offsetHeight, speed) === "close") {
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

// A screen inside a page, such as a form over its list, behaves like its own screen: it opens at the
// top, the phone's Back returns to the list (touch screens), and the list comes back where it was.
//   const screen = innerScreen({ isOpen: () => data.mode === "form", onBack: () => (data.mode = "list") });
//   (over: () => true while the form floats over the list, which then stays where it is)
//   screen.restore() // after a list reload, to put the scroll position back again
//   screen.alive()   // false once the page was left
export function innerScreen({ isOpen, onBack, over }) {
  let pushed = false;
  let dead = false;
  let saved = [0, 0];
  const scrollers = () => [document.querySelector(".ps-page.page"), document.querySelector(".ps-page .page-content")];
  const restore = () => requestAnimationFrame(() => requestAnimationFrame(() => {
    if (dead) return;
    scrollers().forEach((el, i) => { if (el) el.scrollTop = saved[i]; });
  }));
  const pageHash = window.location.hash;
  const onPop = () => {
    if (window.location.hash !== pageHash) return leave(); // went to another page, not Back
    if (history.state?.psForm) return;
    if (pbDialogOpen()) { // Back closed a confirm on top of the form, not the form
      history.pushState({ ...(history.state || {}), psForm: 1 }, "");
      return;
    }
    pushed = false;
    window.removeEventListener("popstate", onPop);
    onBack();
  };
  // a form step left behind by an earlier visit (the page was left with its form open): drop it, so it
  // doesn't swallow a Back press. Same address, so this only fires popstate, the page isn't rebuilt.
  if (history.state?.psForm) history.back();
  let wasOpen = false;
  let w = null;
  // leaving the page ends this screen for good: late answers from the server can't touch the next page
  function leave() {
    dead = true;
    pushed = false;
    window.removeEventListener("popstate", onPop);
    window.removeEventListener("hashchange", leave);
    w?.unwatch?.();
  }
  window.addEventListener("hashchange", leave);
  w = watch(() => !!isOpen(), (open) => {
    if (dead || open === wasOpen) return;
    wasOpen = open;
    if (open) {
      saved = scrollers().map((el) => el?.scrollTop || 0);
      if (!over?.()) scrollers().forEach((el) => { if (el) el.scrollTop = 0; });
      if (backCloses() && !pushed) {
        history.pushState({ ...(history.state || {}), psForm: 1 }, "");
        pushed = true;
        window.addEventListener("popstate", onPop);
      }
    } else {
      if (pushed) {
        pushed = false;
        window.removeEventListener("popstate", onPop);
        if (history.state?.psForm) history.back();
      }
      restore();
    }
  });
  return { restore, alive: () => !dead };
}

// A form over its list, used with innerScreen: a panel at the side of the screen on wide screens, and a
// page of its own on phones (the page header then shows the title and the way back).
export function drawer({ title, desc, onClose, body, foot, onSubmit }) {
  const opener = document.activeElement;
  const onKey = (e) => { if (e.key === "Escape" && !pbDialogOpen() && !document.querySelector("dialog[open]")) onClose(); };
  return t.div(
    {
      className: "ps-drawer",
      onmount: (el) => {
        document.addEventListener("keydown", onKey);
        if (!phoneMedia()) el.querySelector(".ps-drawer-body input")?.focus({ preventScroll: true });
      },
      onunmount: () => {
        document.removeEventListener("keydown", onKey);
        if (opener?.isConnected) opener.focus?.({ preventScroll: true });
      },
      onclick: (e) => { if (e.target === e.currentTarget) onClose(); },
    },
    t.form(
      { className: "ps-form ps-drawer-panel", autocomplete: "off", "aria-label": title, onsubmit: (e) => { e.preventDefault(); onSubmit(); } },
      t.div({ className: "ps-sheet-head" },
        t.div({ className: "ps-sheet-titles" }, t.h2({ className: "ps-sheet-title" }, title), desc ? t.p({ className: "ps-sheet-desc" }, desc) : ""),
        t.button({ type: "button", className: "ps-round", title: () => tr("common.close"), "aria-label": () => tr("common.close"), onclick: () => onClose() }, t.i({ className: "ri-close-line", ariaHidden: true }))),
      t.div({ className: "ps-drawer-body" }, body),
      t.div({ className: "ps-actions" }, foot)),
  );
}
