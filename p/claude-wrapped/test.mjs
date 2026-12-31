import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const D = JSON.parse(html.match(/const D=(\{.*?\});\n/s)[1]);
const sum = (a) => a.reduce((x, y) => x + y, 0);
const perTopic = "TBIAFHP".split("").map((_, i) => sum(D.days.map((d) => d[i + 1])));

test("the data matches the totals on the page", () => {
  assert.equal(sum(perTopic), 3021);
  assert.equal(D.days.length, 117);
  assert.equal(sum(D.hr), 3021);
  assert.equal(sum(D.dow), 3021);
  assert.equal(sum(D.runs.map((r) => r[1])), 929);
  assert.equal(perTopic[6], 462);
});

test("monthly topic counts match the daily ones", () => {
  "TBIAFHP".split("").forEach((k, i) => assert.equal(sum(D.mon[k]), perTopic[i], k));
});

// The page is public, so its data must stay as counts, with no message text or chat names
test("the data holds only numbers", () => {
  assert.deepEqual(Object.keys(D).sort(), ["days", "dow", "hr", "mon", "runs"]);
  assert.ok([D.days, D.runs, D.hr, D.dow, Object.values(D.mon)].flat(3).every(Number.isInteger));
});
