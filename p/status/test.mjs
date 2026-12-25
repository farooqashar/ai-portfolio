import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { check, checkerFailed, classify, record, targets } from "./check.mjs";

const site = { id: "a", name: "A", url: "https://a.example/", group: "sites" };
const at = (s) => new Date(s);

test("every live link in the gallery is monitored once", () => {
  const projects = JSON.parse(readFileSync(new URL("../../projects.json", import.meta.url), "utf8"));
  const list = targets(projects);
  const expected = projects.filter((p) => p.url && !p.url.startsWith("https://github.com/")).map((p) => p.id);
  assert.deepEqual(list.map((t) => t.id).filter((id) => id !== "main-site"), expected);
  assert.equal(new Set(list.map((t) => t.id)).size, list.length);
  for (const t of list) assert.match(t.url, /^https:\/\//);
});

test("status codes", () => {
  assert.deepEqual([200, 204, 304].map(classify), ["up", "up", "up"]);
  assert.deepEqual([401, 403, 429].map(classify), ["blocked", "blocked", "blocked"]);
  assert.deepEqual([0, 404, 500, 503].map(classify), ["down", "down", "down", "down"]);
});

test("a failure is retried before it counts", async () => {
  const run = async (states) => {
    let n = 0;
    const r = await check(site, { wait: 0, attempt: async () => ({ state: states[n++], code: 0, ms: null }) });
    return [r.state, n];
  };
  assert.deepEqual(await run(["up"]), ["up", 1]);
  assert.deepEqual(await run(["down", "up"]), ["up", 2]);
  assert.deepEqual(await run(["down", "down", "down"]), ["down", 3]);
});

test("history counts checks per day and keeps 90 days", () => {
  let data = record(null, [{ ...site, state: "up", code: 200, ms: 90 }], at("2026-12-25T10:00:00Z"));
  data = record(data, [{ ...site, state: "down", code: 500, ms: 80 }], at("2026-12-25T10:15:00Z"));
  assert.deepEqual(data.sites[0].days, [["2026-12-25", 2, 1]]);
  assert.equal(data.sites[0].since, "2026-12-25T10:15:00.000Z");
  data = record(data, [{ ...site, state: "down", code: 500, ms: 80 }], at("2026-12-26T10:15:00Z"));
  assert.equal(data.sites[0].since, "2026-12-25T10:15:00.000Z");
  assert.equal(data.sites[0].days.length, 2);
  data = record(data, [{ ...site, state: "up", code: 200, ms: 80 }], at("2027-03-25T10:15:00Z"));
  assert.deepEqual(data.sites[0].days.map((d) => d[0]), ["2026-12-26", "2027-03-25"]);
  assert.equal(data.started, "2026-12-25T10:00:00.000Z");
});

test("a blocked check doesn't change uptime, and removed sites drop out", () => {
  const first = record(null, [{ ...site, state: "up", code: 200, ms: 1 }, { ...site, id: "b", state: "up", code: 200, ms: 1 }], at("2026-12-25T10:00:00Z"));
  const next = record(first, [{ ...site, state: "blocked", code: 403, ms: 1 }], at("2026-12-25T10:15:00Z"));
  assert.deepEqual(next.sites.map((s) => s.id), ["a"]);
  assert.deepEqual(next.sites[0].days, [["2026-12-25", 1, 1]]);
});

test("a round where nothing answers is thrown away", () => {
  assert.equal(checkerFailed([{ state: "down" }, { state: "blocked" }]), true);
  assert.equal(checkerFailed([{ state: "down" }, { state: "up" }]), false);
});
