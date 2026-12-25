import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { byRepo, MERGED_URL, OPEN_URL, source, toPanel } from "./data.mjs";

const pr = (repo, number, login, extra = {}) => ({
  repository_url: `https://api.github.com/repos/farooqashar/${repo}`, number, title: `PR ${number}`, user: { login },
  created_at: "2026-12-01T00:00:00Z", closed_at: null, html_url: `https://github.com/farooqashar/${repo}/pull/${number}`, ...extra,
});
const result = (items) => ({ total_count: items.length, incomplete_results: false, items });

test("only public repos are searched", () => {
  for (const url of [OPEN_URL, MERGED_URL]) assert.match(new URL(url).searchParams.get("q"), /\bis:public\b/);
});

test("who opened a pull request", () => {
  assert.deepEqual(["farooqashar", "dependabot[bot]", "devin-ai-integration[bot]", "someone"].map(source), ["me", "deps", "agent", "other"]);
});

test("merged pull requests are newest first, and partial results are refused", () => {
  const merged = result([pr("a", 1, "farooqashar", { closed_at: "2026-12-02T00:00:00Z" }), pr("a", 2, "farooqashar", { closed_at: "2026-12-05T00:00:00Z" })]);
  const panel = toPanel(result([pr("b", 3, "dependabot[bot]")]), merged);
  assert.deepEqual(panel.merged.map((i) => i.id), ["a#2", "a#1"]);
  assert.equal(panel.open[0].by, "dependabot");
  assert.throws(() => toPanel({ ...result([]), incomplete_results: true }, merged));
  assert.throws(() => toPanel({ message: "rate limited" }, merged));
});

test("dependency updates are grouped by repo", () => {
  const items = toPanel(result([pr("a", 1, "dependabot[bot]"), pr("b", 2, "dependabot[bot]"), pr("b", 3, "dependabot[bot]")]), result([])).open;
  assert.deepEqual(byRepo(items).map((g) => [g.repo, g.list.length]), [["b", 2], ["a", 1]]);
});

test("the saved copy has what the page needs", () => {
  const s = JSON.parse(readFileSync(new URL("snapshot.json", import.meta.url), "utf8"));
  assert.ok(!Number.isNaN(Date.parse(s.updated)) && s.merged.length && s.mergedTotal >= s.merged.length);
  for (const i of [...s.open, ...s.merged]) assert.ok(i.id && i.title && i.url.startsWith("https://github.com/farooqashar/"));
});
