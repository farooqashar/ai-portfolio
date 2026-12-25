#!/usr/bin/env node
// Refresh the pull requests in contributions.json from GitHub's public API.
//
//   node p/open-source/update.mjs
//
// Keeps the hand-written "what" and "did" text. A project that isn't in the file
// yet is added with empty text and listed at the end, ready to be filled in.

import fs from "node:fs";
import { pathToFileURL } from "node:url";

const USER = "farooqashar";
const file = new URL("contributions.json", import.meta.url);

/** Merge GitHub search results into the saved data. Pure, so it can be tested. */
export function merge(data, items, today) {
  const projects = data.projects.map((p) => ({ ...p, pulls: [] }));
  const added = [];
  let skipped = 0;
  for (const item of items) {
    const repo = item.repository_url.split("/repos/")[1];
    const merged = item.pull_request.merged_at;
    // Closed without merging, or only undoing something: not a contribution to show
    if ((!merged && item.state !== "open") || /^revert\b/i.test(item.title)) {
      skipped++;
      continue;
    }
    let project = projects.find((p) => p.repo === repo);
    if (!project) {
      project = { repo, group: "open-source", what: "", did: "", pulls: [] };
      projects.push(project);
      added.push(repo);
    }
    project.pulls.push({
      number: item.number,
      title: item.title.replace(/`([^`]*)`(?=\w)/g, "$1 ").replaceAll("`", ""),
      state: merged ? "merged" : "open",
      date: (merged || item.created_at).slice(0, 10),
    });
  }
  // Newest merged work first; projects with nothing merged yet go last
  const latest = (p) => p.pulls.find((r) => r.state === "merged")?.date || "";
  const kept = projects.filter((p) => p.pulls.length);
  for (const p of kept) p.pulls.sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
  kept.sort((a, b) => latest(b).localeCompare(latest(a)) || b.pulls[0].date.localeCompare(a.pulls[0].date));
  return { data: { updated: today, skipped, projects: kept }, added };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const items = [];
  for (let page = 1; ; page++) {
    const q = encodeURIComponent(`type:pr is:public author:${USER} -user:${USER}`);
    const res = await fetch(`https://api.github.com/search/issues?q=${q}&per_page=100&page=${page}`, {
      headers: { accept: "application/vnd.github+json", "user-agent": USER },
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const body = await res.json();
    // A partial answer would drop saved pull requests
    if (body.incomplete_results) throw new Error("GitHub returned an incomplete list. Try again in a minute.");
    items.push(...body.items);
    if (items.length >= body.total_count || !body.items.length) break;
  }
  const { data, added } = merge(JSON.parse(fs.readFileSync(file, "utf8")), items, new Date().toISOString().slice(0, 10));
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  console.log(`Saved ${data.projects.length} projects.`);
  if (added.length) console.log(`Write "what" and "did" for: ${added.join(", ")}`);
}
