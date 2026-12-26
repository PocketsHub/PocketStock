import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const files = new URL("../files/", import.meta.url);
const main = readFileSync(new URL("main.js", files), "utf8");
const names = (dir) => readdirSync(new URL(dir, files)).filter((f) => f.endsWith(".js")).map((f) => f.slice(0, -3)).sort();

test("the start asks for every module at once", () => {
  const libs = [...main.match(/const LIBS = \[([^\]]*)\]/)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(libs, names("lib"));
  const pages = [...main.match(/const PAGES = \{([\s\S]*?)\n\};/)[1].matchAll(/\["(\w+)", "(\w+)"\]/g)];
  assert.deepEqual([...pages.map((m) => m[1]), "home", "products"].sort(), names("pages"));
  for (const [, file, name] of pages) assert.match(readFileSync(new URL(`pages/${file}.js`, files), "utf8"), new RegExp(`export (async )?function ${name}\\b`));
});

test("the start screen is up before the dashboard can draw, and always comes down", () => {
  assert.ok(main.indexOf("document.body.appendChild(splash)") < main.indexOf("const loaded ="));
  assert.equal(main.match(/endSplash\(\)/g).length, 3); // its definition, a good start, a failed start
});
