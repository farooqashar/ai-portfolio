import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { merge } from "./update.mjs";

const pull = (repo, number, title, state, created, merged = null) => ({
  repository_url: `https://api.github.com/repos/${repo}`, number, title, state, created_at: created, pull_request: { merged_at: merged },
});

test("updating keeps the written text, skips reverts and unmerged work, and reports new projects", () => {
  const before = { projects: [{ repo: "o/a", group: "team", what: "What", did: "Did", pulls: [] }] };
  const { data, added } = merge(before, [
    pull("o/a", 1, "First", "closed", "2024-01-01T00:00:00Z", "2024-01-03T00:00:00Z"),
    pull("o/a", 2, "Dropped", "closed", "2024-01-02T00:00:00Z"),
    pull("o/a", 3, 'Revert "First"', "open", "2024-01-04T00:00:00Z"),
    pull("o/new", 9, "Add `x`and `y`", "open", "2025-05-05T00:00:00Z"),
  ], "2026-01-01");
  assert.deepEqual(added, ["o/new"]);
  assert.equal(data.skipped, 2);
  assert.deepEqual(data.projects.map((p) => p.repo), ["o/a", "o/new"]);
  assert.deepEqual(data.projects[1].pulls, [{ number: 9, title: "Add x and y", state: "open", date: "2025-05-05" }]);
  assert.equal(data.projects[0].what, "What");
  assert.equal(data.projects[0].pulls[0].date, "2024-01-03");
});

test("every saved project has its text and pull requests", () => {
  const { projects } = JSON.parse(readFileSync(new URL("contributions.json", import.meta.url), "utf8"));
  for (const p of projects) {
    assert.ok(p.what && p.did && p.pulls.length, p.repo);
    assert.ok(["open-source", "team"].includes(p.group), p.repo);
  }
});
