import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const d = JSON.parse(fs.readFileSync(new URL("runs.json", import.meta.url), "utf8"));
const words = (s) => (s ? s.split(/\s+/).length : 0);
const whole = (s) => words(s) >= 90 && /([.!?”"]|bro)$/.test(s);
const pitch = (who, where) => d.second[d.travelers.indexOf(who) * d.countries.length + d.countries.indexOf(where)];

test("both runs cover every traveler and country", () => {
  assert.equal(d.travelers.length * d.countries.length, 200);
  for (const key of ["first", "second", "seconds"]) assert.equal(d[key].length, 200);
});

test("the counts on the page match the data", () => {
  assert.equal(d.first.filter((s) => !s).length, 109);
  assert.equal(d.first.filter((s) => s && !whole(s)).length, 11);
  assert.equal(d.first.filter(whole).length, 80);
  assert.ok(d.second.every((s) => words(s) > 60));
  assert.ok(Math.max(...d.seconds) <= 45);
});

test("the fact checks on the page hold", () => {
  assert.doesNotMatch(pitch("a historian", "Italy"), /Amalfi|Naples/);
  assert.doesNotMatch(pitch("an architect", "Portugal"), /azulejo|fado/i);
  assert.doesNotMatch(pitch("a night owl", "Iceland"), /midnight.sun/i);
  const us = d.travelers.filter((who) => /Atlanta|Savannah/.test(pitch(who, "Georgia")));
  assert.deepEqual(us, ["a hiker", "a beach bum"]);
  assert.match(pitch("a hiker", "Georgia"), /Atlanta[\s\S]*Appalachian Trail/);
  assert.match(pitch("a beach bum", "Georgia"), /Tybee Island[\s\S]*Savannah/);
  assert.equal(d.travelers.filter((who) => /Tbilisi/.test(pitch(who, "Georgia"))).length, 8);
});
