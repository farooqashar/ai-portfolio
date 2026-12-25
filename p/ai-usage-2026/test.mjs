import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as D from "./data.mjs";
import { formatNumber, tokensSince, monthIndex, linearScale, logScale } from "./chart.mjs";

const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
const html = read("./index.html");
const app = read("./app.mjs");

test("every cited source exists and every source is a linked, cited page", () => {
  const used = [
    ...[...html.matchAll(/data-cite="([^"]+)"/g)].flatMap((m) => m[1].split(",")),
    ...D.BIG_NUMBERS.flatMap((n) => n.src),
    ...Object.values(D.TOKEN_SERIES).flatMap((s) => s.src),
    ...D.TIMELINE.map((t) => t[4]),
  ];
  for (const key of used) assert.ok(D.SOURCES[key], `unknown source "${key}"`);
  for (const [key, [title, url]] of Object.entries(D.SOURCES)) {
    assert.ok(title, key);
    assert.match(url, /^https:\/\//, key);
    assert.ok(used.includes(key), `source "${key}" is never cited`);
  }
});

test("the elements the script fills are on the page", () => {
  for (const [, id] of app.matchAll(/\$\("([\w-]+)"\)/g)) assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
});

test("series line up", () => {
  for (const s of D.SHARE) {
    assert.equal(s.values.length, D.SHARE_MONTHS.length, s.name);
  }
  const shareMonths = D.SHARE_MONTHS.map(monthIndex);
  assert.deepEqual(shareMonths, [...shareMonths].sort((a, b) => a - b));
  D.SHARE_MONTHS.forEach((m, i) => assert.ok(D.SHARE.reduce((t, s) => t + s.values[i], 0) <= 100.5, m));
  for (const [year, values] of Object.entries(D.PEW)) assert.equal(values.length, D.PEW_AGES.length, year);
  for (const points of [D.CHATGPT_WAU, ...D.RUN_RATE.map((s) => s.points)]) {
    const months = points.map(([m]) => monthIndex(m));
    assert.deepEqual(months, [...months].sort((a, b) => a - b));
  }
});

test("headline figures match the chart data", () => {
  const value = (part) => D.BIG_NUMBERS.find((n) => n.label.includes(part)).value;
  assert.equal(value("ChatGPT") * 1000, D.CHATGPT_WAU.at(-1)[1]);
  assert.equal(value("NVIDIA"), D.NVIDIA.at(-1)[1]);
  assert.equal(value("AI spending").toFixed(2), (D.GARTNER.reduce((t, r) => t + r[2], 0) / 1000).toFixed(2));
  assert.equal(D.TOKEN_SERIES.api.points.at(-1)[1] * 1e9, D.API_TOKENS_PER_MINUTE);
});

test("chart helpers", () => {
  assert.equal(formatNumber(142393), "142,393");
  assert.equal(formatNumber(1.2, 1), "1.2");
  assert.equal(tokensSince(0, 32e9), 0);
  assert.equal(tokensSince(60000, 32e9), 32e9);
  assert.equal(monthIndex("2026-01") - monthIndex("2025-12"), 1);
  assert.equal(linearScale(0, 10, 100, 0)(5), 50);
  assert.equal(logScale(1, 100, 0, 200)(10), 100);
});
