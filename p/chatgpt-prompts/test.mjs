import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const D = JSON.parse(html.match(/const D=(\{.*?\});const \$/s)[1]);
const sum = (a) => a.reduce((x, y) => x + y, 0);

test("the data matches the title and totals on the page", () => {
  assert.equal(D.n, 3950);
  assert.equal(sum(D.len), D.n);
  assert.equal(D.tree.length, 16);
  const share = sum(D.tree.map((t) => t[1])) / D.n;
  assert.ok(share > 0.4 && share < 0.5);
});

test("no branch is bigger than the word it grows from", () => {
  for (const [w, n, next] of D.tree) {
    assert.ok(sum(next.map((x) => x[1])) <= n, w);
    for (const [v, k, third] of next) assert.ok(sum(third.map((x) => x[1])) <= k, `${w} ${v}`);
  }
});

// The page is public, so only common openings may appear, never a rare one that could identify a prompt
test("only common openings are in the data", () => {
  for (const [w, , next] of D.tree) {
    assert.match(w, /^[a-z']+$/);
    for (const [v, k, third] of next) {
      assert.ok(k >= 8 && /^[a-z']+$/.test(v));
      assert.ok(third.every(([x, m]) => m >= 5 && /^[a-z']+$/.test(x)));
    }
  }
});
