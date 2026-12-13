// Barcode encoders (pure, no DOM): Code 128, EAN-13 and QR (QR through vendor/qrcode.mjs).
//
// encode(format, text) -> { kind: "linear", modules: [bool...], text } for 1D codes (one entry per module, true = bar)
//                      or { kind: "matrix", size, dark: (row, col) => bool, text } for QR.
// Throws an Error with .code = "unsupported_text" when the text can't be encoded in that format.
import qrcode from "../vendor/qrcode.mjs";

export const FORMATS = ["code128", "qr", "ean13"];

// Code 128 bar/space widths for values 0..106 (106 = stop, which has a 7th element: the final bar).
const C128 = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];
const START_B = 104, START_C = 105, CODE_B = 100, CODE_C = 99, STOP = 106;

function fail(msg) {
  const e = new Error(msg);
  e.code = "unsupported_text";
  return e;
}

const isDigit = (ch) => ch >= "0" && ch <= "9";
function digitRun(s, i) {
  let n = 0;
  while (i + n < s.length && isDigit(s[i + n])) n++;
  return n;
}

// Code 128 symbol values (start .. data .. checksum .. stop) for printable ASCII text, using set C for
// long digit runs (shorter bars) and set B for everything else.
export function code128Values(text) {
  const s = String(text ?? "");
  if (!s.length) throw fail("empty");
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 126) throw fail("code128 supports printable ASCII only");
  }
  const vals = [];
  let set;
  let i = 0;
  const lead = digitRun(s, 0);
  if (lead >= 4 || (lead === s.length && lead >= 2 && lead % 2 === 0)) {
    set = "C";
    vals.push(START_C);
  } else {
    set = "B";
    vals.push(START_B);
  }
  while (i < s.length) {
    if (set === "C") {
      const run = digitRun(s, i);
      if (run >= 2) {
        vals.push(parseInt(s.slice(i, i + 2), 10));
        i += 2;
        continue;
      }
      vals.push(CODE_B);
      set = "B";
      continue;
    }
    const run = digitRun(s, i);
    // switch to C for an even run of 4+ digits (an odd run keeps its first digit in B)
    if (run >= 4) {
      if (run % 2 === 1) {
        vals.push(s.charCodeAt(i) - 32);
        i++;
      }
      vals.push(CODE_C);
      set = "C";
      continue;
    }
    vals.push(s.charCodeAt(i) - 32);
    i++;
  }
  let sum = vals[0];
  for (let k = 1; k < vals.length; k++) sum += vals[k] * k;
  vals.push(sum % 103, STOP);
  return vals;
}

// widths string ("2122..", bar first) -> modules
function widthsToModules(widths, out, startBar = true) {
  let bar = startBar;
  for (const w of widths) {
    for (let k = 0; k < Number(w); k++) out.push(bar);
    bar = !bar;
  }
  return out;
}

export function code128(text) {
  const out = [];
  for (const v of code128Values(text)) widthsToModules(C128[v], out);
  return out;
}

// EAN-13 ------------------------------------------------------------------

const EAN_L = ["3211", "2221", "2122", "1411", "1132", "1231", "1114", "1312", "1213", "3112"];
const EAN_G = EAN_L.map((w) => w.split("").reverse().join(""));
// parity of digits 2..7 (1 = G) chosen by the first digit
const EAN_FIRST = [0x00, 0x0b, 0x0d, 0x0e, 0x13, 0x19, 0x1c, 0x15, 0x16, 0x1a];

export function eanCheckDigit(twelve) {
  let sum = 0;
  for (let k = 0; k < 12; k++) sum += Number(twelve[k]) * (k % 2 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
}

// 12 digits -> 13 with the check digit; 13 digits must already carry a valid check digit. Otherwise null.
export function normalizeEan13(text) {
  const s = String(text ?? "").trim();
  if (/^\d{12}$/.test(s)) return s + eanCheckDigit(s);
  if (/^\d{13}$/.test(s) && eanCheckDigit(s) === s[12]) return s;
  return null;
}

export function ean13(text) {
  const s = normalizeEan13(text);
  if (!s) throw fail("ean13 needs 12 or 13 digits");
  const out = [];
  widthsToModules("111", out);
  const parity = EAN_FIRST[Number(s[0])];
  for (let k = 1; k <= 6; k++) {
    const g = (parity >> (6 - k)) & 1;
    widthsToModules((g ? EAN_G : EAN_L)[Number(s[k])], out, false);
  }
  widthsToModules("11111", out, false);
  for (let k = 7; k <= 12; k++) widthsToModules(EAN_L[Number(s[k])], out, true);
  widthsToModules("111", out);
  return { modules: out, text: s };
}

// QR ------------------------------------------------------------------------

export function qr(text, ecLevel = "M") {
  const s = String(text ?? "");
  if (!s.length) throw fail("empty");
  const q = qrcode(0, ["L", "M", "Q", "H"].includes(ecLevel) ? ecLevel : "M");
  q.addData(s);
  q.make();
  const size = q.getModuleCount();
  return { size, dark: (r, c) => q.isDark(r, c) };
}

// Which formats can carry this text (EAN-13 only for 12/13 digit numbers).
export function formatsFor(text) {
  const out = [];
  try { code128Values(text); out.push("code128"); } catch (_) { /* not encodable */ }
  if (String(text ?? "").length) out.push("qr");
  if (normalizeEan13(text)) out.push("ean13");
  return out;
}

export function encode(format, text, opts = {}) {
  if (format === "qr") return { kind: "matrix", ...qr(text, opts.ecLevel), text: String(text) };
  if (format === "ean13") {
    const e = ean13(text);
    return { kind: "linear", modules: e.modules, text: e.text };
  }
  return { kind: "linear", modules: code128(text), text: String(text) };
}
