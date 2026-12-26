// Camera barcode scanner: full screen on phones, a dialog on bigger screens.
//
//   openScanner({ onCode(code) {...}, continuous: false, title })
//
// Uses the phone's back camera. Decoding uses the browser's BarcodeDetector when it has one (Android
// Chrome) and otherwise the bundled zxing decoder (iPhone Safari, Firefox), loaded on first use.
// The camera stops as soon as the sheet closes. A typed code works too (no camera, or a damaged label).
// In continuous mode the sheet stays open and every new code is passed on (a repeat of the same code
// within 1.5 s is ignored); otherwise it closes after the first code.
import { tr } from "./i18n.js";
import { openSheet } from "./sheet.js";
import { pickFormats, cleanScan, dedupe, toLuminance, decodeLuminance } from "./scanlogic.js";

const ZXING_URL = new URL("../vendor/zxing.min.js", import.meta.url).href;
let zxingLoading = null;
function loadZxing() {
  if (globalThis.ZXing) return Promise.resolve(globalThis.ZXing);
  zxingLoading ||= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = ZXING_URL;
    s.onload = () => (globalThis.ZXing ? resolve(globalThis.ZXing) : reject(new Error("zxing missing")));
    s.onerror = () => { zxingLoading = null; reject(new Error("zxing load failed")); };
    document.head.appendChild(s);
  });
  return zxingLoading;
}

// -> async (video, canvas) => code | ""
async function makeDecoder() {
  if ("BarcodeDetector" in globalThis) {
    try {
      const formats = pickFormats(await globalThis.BarcodeDetector.getSupportedFormats());
      if (formats.length) {
        const det = new globalThis.BarcodeDetector({ formats });
        return async (video) => {
          const found = await det.detect(video);
          return found.length ? cleanScan(found[0].rawValue) : "";
        };
      }
    } catch (_) { /* fall back to zxing */ }
  }
  const ZX = await loadZxing();
  return async (video, canvas) => {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return "";
    // the middle of the picture (where the guide box is), at most 800 px wide: fast enough on phones
    const cw = Math.round(vw * 0.8), ch = Math.round(vh * 0.6);
    const scale = Math.min(1, 800 / cw);
    canvas.width = Math.round(cw * scale);
    canvas.height = Math.round(ch * scale);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(video, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return decodeLuminance(ZX, toLuminance(img.data, img.width, img.height), img.width, img.height);
  };
}

function cameraError(err) {
  if (!window.isSecureContext) return tr("scan.err_https");
  if (!navigator.mediaDevices?.getUserMedia) return tr("scan.err_unsupported");
  if (err?.name === "NotAllowedError" || err?.name === "SecurityError") return tr("scan.err_denied");
  if (err?.name === "NotFoundError" || err?.name === "OverconstrainedError") return tr("scan.err_no_camera");
  if (err?.name === "NotReadableError") return tr("scan.err_busy");
  return tr("scan.err_generic");
}

function feedback() {
  try { navigator.vibrate?.(60); } catch (_) { /* not supported */ }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    feedback.ctx ||= new AC();
    const ctx = feedback.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 1320;
    g.gain.setValueAtTime(0.12, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.13);
  } catch (_) { /* sound is optional */ }
}

export function openScanner({ onCode, continuous = false, title } = {}) {
  const s = store({ status: "starting", error: "", torch: false, hasTorch: false, last: "", miss: "", count: 0, manual: "" });
  let stream = null, timer = null, stopped = false, dd = null, busy = false;
  const video = t.video({ className: "ps-scan-video", playsInline: true, muted: true, autoplay: true, "html-playsinline": "" });
  const canvas = document.createElement("canvas");

  function stop() {
    stopped = true;
    clearTimeout(timer);
    stream?.getTracks().forEach((k) => k.stop());
    stream = null;
  }

  function deliver(raw) {
    const code = cleanScan(raw);
    if (!code) return;
    const r = dedupe(dd, code, Date.now());
    dd = r.state;
    if (!r.accept) return;
    feedback();
    s.last = code;
    s.miss = "";
    if (!continuous) close();
    // onCode may answer (or resolve to) { ok: false, message } when the code is unknown
    Promise.resolve()
      .then(() => onCode?.(code))
      .then((res) => {
        if (res && res.ok === false) s.miss = res.message || tr("scan.not_found", { code });
        else s.count++;
      })
      .catch((err) => console.warn(err));
  }

  async function start() {
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (stopped) return stop();
      video.srcObject = stream;
      await video.play().catch(() => {});
      const track = stream.getVideoTracks()[0];
      s.hasTorch = !!track?.getCapabilities?.().torch;
      const decode = await makeDecoder();
      if (stopped) return;
      s.status = "scanning";
      const loop = async () => {
        if (stopped) return;
        if (!busy && video.readyState >= 2) {
          busy = true;
          try {
            const code = await decode(video, canvas);
            if (code && !stopped) deliver(code);
          } catch (_) { /* a frame that can't be read */ }
          busy = false;
        }
        if (!stopped) timer = setTimeout(loop, 120);
      };
      loop();
    } catch (err) {
      stop();
      s.status = "error";
      s.error = cameraError(err);
    }
  }

  async function toggleTorch() {
    const track = stream?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !s.torch }] });
      s.torch = !s.torch;
    } catch (_) { s.hasTorch = false; }
  }

  const close = openSheet({
    title: title || (() => tr("scan.title")),
    className: "ps-scan-sheet" + (continuous ? " is-continuous" : ""),
    onClose: stop,
    body: () => [
      t.div(
        { className: () => "ps-scan-view" + (s.status === "error" ? " is-error" : "") },
        video,
        t.div({ className: "ps-scan-guide", ariaHidden: true }, t.i({}), t.i({}), t.i({}), t.i({}), t.span({ className: "ps-scan-laser" })),
        () => (s.status === "starting" ? t.div({ className: "ps-scan-overlay" }, t.span({ className: "loader" }), t.span({}, () => tr("scan.starting"))) : ""),
        () => (s.status === "error" ? t.div({ className: "ps-scan-overlay" }, t.i({ className: "ri-camera-off-line", ariaHidden: true }), t.span({}, s.error)) : ""),
        () => (s.hasTorch
          ? t.button({ type: "button", className: () => "ps-round ps-scan-torch" + (s.torch ? " active" : ""), title: () => tr("scan.torch"), "aria-label": () => tr("scan.torch"), "aria-pressed": () => String(!!s.torch), onclick: toggleTorch }, t.i({ className: "ri-flashlight-line", ariaHidden: true }))
          : ""),
      ),
      t.p({ className: "ps-scan-hint" }, () => (continuous ? tr("scan.hint_continuous") : tr("scan.hint"))),
      () => {
        if (!continuous || !s.last) return "";
        if (s.miss) return t.div({ className: "ps-scan-last is-miss", role: "status" }, t.i({ className: "ri-error-warning-fill", ariaHidden: true }), t.span({}, s.miss));
        return t.div({ className: "ps-scan-last", role: "status" }, t.i({ className: "ri-checkbox-circle-fill", ariaHidden: true }), t.span({}, () => tr("scan.added", { code: s.last, n: s.count })));
      },
      t.form(
        { className: "ps-scan-manual", onsubmit: (e) => { e.preventDefault(); const c = s.manual; s.manual = ""; dd = null; deliver(c); } },
        t.input({ type: "text", autocomplete: "off", autocapitalize: "characters", spellcheck: false, placeholder: () => tr("scan.type_code"), "aria-label": () => tr("scan.type_code"), value: () => s.manual, oninput: (e) => (s.manual = e.target.value) }),
        t.button({ type: "submit", className: "btn ps-scan-find", disabled: () => !s.manual.trim() }, t.span({ className: "txt" }, () => tr(continuous ? "scan.use_code" : "scan.find"))),
      ),
      continuous ? t.button({ type: "button", className: "btn expanded ps-scan-done", onclick: () => close() }, t.span({ className: "txt" }, () => tr("common.done"))) : "",
    ],
  });
  start();
  return close;
}

// A small camera button for search boxes.
export function scanButton({ onCode, continuous = false, title } = {}) {
  return t.button(
    { type: "button", className: "ps-scan-btn", title: () => tr("scan.button"), "aria-label": () => tr("scan.button"), onclick: () => openScanner({ onCode, continuous, title }) },
    t.i({ className: "ri-qr-scan-2-line", ariaHidden: true }),
  );
}
