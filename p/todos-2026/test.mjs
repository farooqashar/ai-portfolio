import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const D = JSON.parse(html.match(/const D=(\{.*\});\nconst \$/)[1]);
const sum = (a) => a.reduce((x, y) => x + y, 0);

test("the strokes add up to the total in the headline", () => {
  assert.equal(sum(D.m.flat()) + sum(D.p), 2519);
  assert.equal(D.m.length, D.c.length);
  assert.ok([...D.m, D.p].every((r) => r.length === 12 && r.every(Number.isInteger)));
});

// The page is public: private topics stay one unnamed group, and the only list text is the eight quotes
test("the data holds only totals and eight quotes", () => {
  assert.deepEqual(Object.keys(D).sort(), ["c", "hab", "m", "names", "p", "q", "soft", "wd", "why"]);
  assert.equal(D.q.length, 8);
  assert.ok(D.c.every((c) => !/health|money|faith|work|career|private/i.test(c)));
  assert.ok([...D.soft, ...D.names, ...D.why, ...D.hab].every((r) => r.length === 2 && Number.isInteger(r[1])));
});
