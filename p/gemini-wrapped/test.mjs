import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const D = JSON.parse(html.match(/const D=(\{.*?\});\n/s)[1]);
const sum = (a) => a.reduce((x, y) => x + y, 0);

test("the data matches the totals on the page", () => {
  assert.equal(D.dots.length, 1073);
  assert.equal(new Set(D.dots.map((d) => d[0])).size, 107);
  assert.equal(sum(D.hr), 1073);
  assert.equal(sum(D.dow), 1073);
  assert.equal(D.dots.filter((d) => d[2] === 5).length, 369);
});

test("monthly topic counts match the dots", () => {
  for (const [key, code] of [["T", 0], ["F", 1], ["H", 2], ["D", 3], ["O", 4]])
    assert.equal(sum(D.mon[key]), D.dots.filter((d) => d[2] === code).length, key);
});

// The page is public, so its data must stay at day, hour and topic code, with no prompt text
test("each dot holds only a day, an hour and a topic code", () => {
  assert.deepEqual(Object.keys(D).sort(), ["dots", "dow", "hr", "mon"]);
  assert.ok(D.dots.every((d) => d.length === 3 && d.every(Number.isInteger) && d[2] <= 5));
});
