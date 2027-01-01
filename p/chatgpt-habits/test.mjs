import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const D = JSON.parse(html.match(/const D=(\{.*?\});const \$/s)[1]);
const share = (model, bit) => {
  const rows = D.rows.filter((r) => D.models[r[1]] === model);
  return Math.round((100 * rows.filter((r) => (r[2] >> bit) & 1).length) / rows.length);
};

test("the data matches the numbers quoted in the gallery", () => {
  assert.equal(D.rows.length, 4082);
  assert.equal(share("GPT-5", 0), 96);
  assert.equal(share("GPT-6", 0), 8);
});

test("every named model has at least 30 replies", () => {
  D.models.slice(1).forEach((m, i) => assert.ok(D.rows.filter((r) => r[1] === i + 1).length >= 30, m));
});

// The page is public, so its data must stay at month, model and yes/no flags, with no chat text
test("each reply holds only a month, a model and five flags", () => {
  assert.deepEqual(Object.keys(D).sort(), ["models", "months", "rows"]);
  assert.ok(D.months.every((m) => /^\d{4}-\d{2}$/.test(m)));
  assert.ok(D.rows.every((r) => r.length === 3 && r.every(Number.isInteger) && r[2] >= 0 && r[2] < 32));
});
