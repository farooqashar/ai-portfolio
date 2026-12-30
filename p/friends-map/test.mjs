import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const data = JSON.parse(readFileSync(new URL("./data.json", import.meta.url), "utf8"));
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const rows = data.regions.flatMap((r) => r.rows);

test("no published group is small enough to point to a person", () => {
  for (const r of [...rows, { name: "unplaced", n: data.unplaced }]) assert.ok(r.n >= 3, `${r.name} has only ${r.n}`);
});

test("rows and unplaced friends add up to the total", () => {
  assert.equal(rows.reduce((t, r) => t + r.n, 0) + data.unplaced, data.located);
});

test("the built page is up to date with data.json", () => {
  for (const r of data.regions.filter((r) => !r.abroad).flatMap((r) => r.rows)) assert.ok(html.includes(`<td>${r.name}</td><td>${r.n}</td>`), r.name);
  assert.doesNotMatch(html, /\{\{|NaN|undefined/);
});
