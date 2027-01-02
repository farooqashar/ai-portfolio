import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const X = JSON.parse(html.match(/^const X=(\{.*\});$/m)[1]);
const sum = (a) => a.reduce((x, y) => x + y, 0);

test("the groups, foods and long tail add up", () => {
  assert.equal(sum(X.cats.map((c) => c[1])), X.total);
  assert.equal(sum(X.tail.map((t) => t[1])), X.diff);
  assert.equal(sum(X.tail.map((t) => t[2])), X.total);
  for (const f of X.foods) {
    assert.equal(sum(f.q), f.c, f.n);
    assert.equal(sum(f.g), f.c, f.n);
  }
});

// The page is public: totals only, no smaller time period than a quarter, no nutrition data
test("the data holds only totals", () => {
  assert.deepEqual(Object.keys(X).sort(), ["base", "brands", "cats", "days", "diff", "foods", "pairs", "rivals", "tail", "total", "week"]);
  assert.ok(X.foods.every((f) => Object.keys(f).sort().join() === "c,g,n,p,q" && f.q.length === 4));
  assert.doesNotMatch(JSON.stringify(X), /calor|protein|sodium|cholest|\d{4}-\d\d/i);
});
