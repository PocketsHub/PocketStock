// Small charts drawn as inline SVG / plain boxes: a sparkline, a day-by-day area chart and a bar list.
// Colours come from style.css. Each chart carries its numbers as text for screen readers.
import { getLang } from "./i18n.js";
import { niceMax, smoothPath } from "./viewlogic.js";

const NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

// newest value last; right-to-left pages read it from the other side
const ordered = (list) => (getLang() === "ar" ? [...list].reverse() : list);

export function sparkline(values) {
  const v = ordered(values);
  const w = 120, h = 28, top = Math.max(...v, 0) || 1;
  const pts = v.map((n, i) => [v.length > 1 ? (i * w) / (v.length - 1) : w / 2, h - 2 - (n / top) * (h - 6)]);
  return svg("svg", { class: "ps-spark", viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: "none", "aria-hidden": "true" },
    svg("path", { class: "ps-wash", d: `${smoothPath(pts)}L${w} ${h}L0 ${h}Z` }),
    svg("path", { class: "ps-stroke", d: smoothPath(pts), "vector-effect": "non-scaling-stroke" }));
}

// rows: [{day, value}]; label(day) -> short axis text; format(value) -> text shown for a value
export function dayChart(rows, { label, format, axis, title }) {
  const list = ordered(rows);
  const max = niceMax(Math.max(...list.map((r) => r.value), 0));
  const n = list.length;
  const x = (i) => ((i + 0.5) * 100) / n;
  const y = (v) => 100 - (v / max) * 100;
  const pts = list.map((r, i) => [x(i), y(r.value)]);
  const newest = getLang() === "ar" ? 0 : n - 1;
  // about 7 day names on wide screens; the first, middle and last always fit
  const every = Math.max(1, Math.ceil(n / 7));
  const named = (i) => Math.abs(i - newest) % every === 0;
  const area = svg("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" },
    svg("path", { class: "ps-wash", d: `${smoothPath(pts)}L${x(n - 1)} 100L${x(0)} 100Z` }),
    svg("path", { class: "ps-stroke", d: smoothPath(pts), "vector-effect": "non-scaling-stroke" }));
  const pick = store({ i: newest });
  const at = () => list[Math.min(pick.i, n - 1)];
  return t.figure({ className: "ps-chart", "aria-label": title },
    t.div({ className: "ps-chart-axis", ariaHidden: true }, [max, max / 2, 0].map((v) => t.span({}, axis(v)))),
    t.div({ className: "ps-chart-plot" },
      t.div({ className: "ps-chart-grid", ariaHidden: true }, t.i({}), t.i({}), t.i({})),
      area,
      t.span({ className: "ps-chart-dot", ariaHidden: true, style: () => `left:${x(pick.i)}%;top:${y(at().value)}%` }),
      t.span({
        className: "ps-chart-tag", ariaHidden: true,
        style: () => `left:clamp(38px, ${x(pick.i)}%, calc(100% - 38px));top:${y(at().value)}%`,
      }, () => format(at().value)),
      // one invisible column per day: hover or tap a day to read its value
      t.div({ className: "ps-chart-hits" }, list.map((r, i) =>
        t.span({ title: label(r.day) + " · " + format(r.value), onpointerenter: () => (pick.i = i), onpointerdown: () => (pick.i = i) })))),
    t.div({ className: "ps-chart-days", ariaHidden: true }, list.map((r, i) =>
      t.span({ className: () => (named(i) ? "" : "is-quiet") + (pick.i === i ? " is-picked" : "") }, named(i) ? label(r.day) : ""))),
    t.figcaption({ className: "ps-sr" }, list.map((r) => label(r.day) + ": " + format(r.value)).join(", ")));
}

// rows: [{name, note, value, text}], biggest bar = full width
export function barList(rows) {
  const top = Math.max(...rows.map((r) => r.value), 0) || 1;
  return t.ul({ className: "ps-bars" }, rows.map((r) =>
    t.li({},
      t.div({ className: "ps-bar-head" }, t.strong({}, r.name), t.small({}, r.note), t.span({ className: "ps-num" }, r.text)),
      t.div({ className: "ps-bar", ariaHidden: true }, t.i({ style: `inline-size:${Math.max(r.value > 0 ? 2 : 0, (r.value / top) * 100).toFixed(1)}%` })))));
}
