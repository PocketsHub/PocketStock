import test from "node:test";
import assert from "node:assert/strict";
import {
  greetingKey, firstName, initial, addDays, daysBetween, periodRange, fillDays, percentChange, niceMax,
  stockLevel, matchesLevel, dayKey, groupByDay, countUnits, toneOf, MAX_FILLED_DAYS,
} from "../files/lib/viewlogic.js";
import { handOff, takeHandOff } from "../files/lib/handoff.js";
import en from "../files/i18n/en.js";
import ar from "../files/i18n/ar.js";

test("greeting follows the time of day", () => {
  assert.equal(greetingKey(5), "home.morning");
  assert.equal(greetingKey(11), "home.morning");
  assert.equal(greetingKey(12), "home.afternoon");
  assert.equal(greetingKey(18), "home.evening");
  assert.equal(greetingKey(2), "home.evening");
  for (const h of [8, 14, 20]) assert.ok(en[greetingKey(h)] && ar[greetingKey(h)]);
});

test("names", () => {
  assert.equal(firstName("  Amina Idrissi "), "Amina");
  assert.equal(firstName(""), "");
  assert.equal(firstName("amina@shop.com"), "amina");
  assert.equal(initial("salma"), "S");
  assert.equal(initial(""), "?");
  assert.equal(initial("سلمى"), "س");
});

test("day math crosses months and years", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(daysBetween("2026-12-26", "2026-12-26"), 1);
  assert.equal(daysBetween("2026-12-20", "2026-12-26"), 7);
  assert.deepEqual(periodRange("today", "2026-12-26"), { from: "2026-12-26", to: "2026-12-26" });
  assert.deepEqual(periodRange("week", "2026-12-26"), { from: "2026-12-20", to: "2026-12-26" });
  assert.deepEqual(periodRange("month", "2026-12-26"), { from: "2026-11-27", to: "2026-12-26" });
  assert.equal(periodRange("custom", "2026-12-26"), null);
});

test("days without sales are filled with zeros", () => {
  const rows = fillDays([{ day: "2026-12-26", count: 2, net: 500 }, { day: "2026-12-24", count: 1, net: 100 }], "2026-12-23", "2026-12-26");
  assert.deepEqual(rows.map((r) => [r.day, r.net]), [["2026-12-23", 0], ["2026-12-24", 100], ["2026-12-25", 0], ["2026-12-26", 500]]);
  // a bad or very long range keeps the server's rows, oldest first
  assert.equal(fillDays([{ day: "2026-01-01", net: 1 }], "x", "2026-12-26").length, 1);
  assert.equal(fillDays([{ day: "2026-01-01", net: 1 }], addDays("2026-12-26", -MAX_FILLED_DAYS), "2026-12-26").length, 1);
});

test("percent change needs something to compare with", () => {
  assert.equal(percentChange(112, 100), 12);
  assert.equal(percentChange(91, 100), -9);
  assert.equal(percentChange(50, 0), null);
  assert.equal(percentChange(0, 40), -100);
});

test("chart axis tops are round and never below the value", () => {
  assert.equal(niceMax(0), 1);
  assert.equal(niceMax(8460), 10000);
  assert.equal(niceMax(1423), 2000);
  assert.equal(niceMax(2300), 2500);
  assert.equal(niceMax(100), 100);
  for (const v of [1, 7, 33, 251, 999, 1001, 123456]) assert.ok(niceMax(v) >= v);
});

test("stock levels", () => {
  assert.equal(stockLevel(0), "out");
  assert.equal(stockLevel(undefined), "out");
  assert.equal(stockLevel(5), "low");
  assert.equal(stockLevel(6), "ok");
  assert.ok(matchesLevel([10, 3], "low"));
  assert.ok(!matchesLevel([10, 3], "out"));
  assert.ok(matchesLevel([10, 0], "out"));
  assert.ok(!matchesLevel([10, undefined], "out"), "a hub that never had the item is not out of stock");
  assert.ok(matchesLevel([undefined], "all"));
});

test("records are grouped by local day", () => {
  const now = new Date(2026, 11, 26, 9, 0);
  const at = (d, h) => new Date(2026, 11, d, h).toISOString().replace("T", " ");
  assert.equal(dayKey(at(26, 1), now), "today");
  assert.equal(dayKey(at(25, 23), now), "yesterday");
  assert.equal(dayKey(at(20, 12), now), "2026-12-20");
  assert.equal(dayKey("nonsense", now), "");
  const groups = groupByDay([{ id: 1, created: at(26, 8) }, { id: 2, created: at(26, 7) }, { id: 3, created: at(25, 7) }], now);
  assert.deepEqual(groups.map((g) => [g.key, g.items.map((i) => i.id)]), [["today", [1, 2]], ["yesterday", [3]]]);
});

test("units and items", () => {
  assert.deepEqual(countUnits([{ quantity: 24 }, { quantity: 12 }, { quantity: 30 }]), { units: 66, items: 3 });
  assert.deepEqual(countUnits(null), { units: 0, items: 0 });
});

test("a product keeps its tile colour", () => {
  assert.equal(toneOf("PS0001"), toneOf("PS0001"));
  assert.ok(new Set(["PS0001", "PS0002", "PS0003", "PS0004", "PS0005"].map(toneOf)).size > 1);
});

test("a handed-over item is taken once", () => {
  handOff("sale", { id: "v1" });
  assert.equal(takeHandOff("transfer"), null);
  assert.equal(takeHandOff("sale").id, "v1");
  assert.equal(takeHandOff("sale"), null);
});
