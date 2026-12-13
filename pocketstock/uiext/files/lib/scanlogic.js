// Pure helpers behind the camera scanner (lib/scanner.js); testable under node.

// BarcodeDetector format names we ask for, in order of preference.
export const DETECTOR_FORMATS = ["code_128", "ean_13", "qr_code", "ean_8", "upc_a", "upc_e", "code_39"];

// zxing BarcodeFormat names for the fallback decoder.
export const ZXING_FORMATS = ["CODE_128", "EAN_13", "QR_CODE", "EAN_8", "UPC_A", "UPC_E", "CODE_39"];

// The formats to use: the wanted ones that the browser supports (keeps our order).
export function pickFormats(supported) {
  const set = new Set(supported || []);
  return DETECTOR_FORMATS.filter((f) => set.has(f));
}

// Raw scanner text -> clean code ("" when nothing usable).
export function cleanScan(text) {
  return String(text ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 64);
}

// PocketBase filter for one exact variant code; null when the code is empty.
export function codeFilter(field, code) {
  const s = cleanScan(code).replace(/[\\"]/g, "");
  if (!s) return null;
  return `${field} = "${s}"`;
}

// Continuous scanning repeats the same code while the camera points at it: ignore a repeat
// within `windowMs`. Returns { accept, state } where state is passed to the next call.
export function dedupe(state, code, now, windowMs = 1500) {
  if (state && state.code === code && now - state.at < windowMs) return { accept: false, state: { code, at: now } };
  return { accept: true, state: { code, at: now } };
}

// RGBA pixels -> 8-bit luminance (what zxing's RGBLuminanceSource expects).
export function toLuminance(rgba, width, height) {
  const out = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) {
    out[j] = (rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114) / 1000;
  }
  return out;
}

// Decode a luminance image with the zxing namespace (window.ZXing in the browser). Returns the text or "".
let readerCache = null;
export function decodeLuminance(ZX, lum, width, height) {
  if (!readerCache || readerCache.ZX !== ZX) {
    const hints = new Map();
    hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, ZXING_FORMATS.map((f) => ZX.BarcodeFormat[f]));
    hints.set(ZX.DecodeHintType.TRY_HARDER, true);
    const reader = new ZX.MultiFormatReader();
    reader.setHints(hints);
    readerCache = { ZX, reader };
  }
  try {
    const src = new ZX.RGBLuminanceSource(lum, width, height);
    const bmp = new ZX.BinaryBitmap(new ZX.HybridBinarizer(src));
    return cleanScan(readerCache.reader.decodeWithState(bmp).getText());
  } catch (_) {
    return "";
  } finally {
    try { readerCache.reader.reset(); } catch (_) { /* nothing to reset */ }
  }
}
