#!/usr/bin/env node
// Check every site in the gallery and add the result to the status history.
//
//   node p/status/check.mjs [--prev <status.json>] [--out <status.json>]
//
// .github/workflows/status.yml runs this on a schedule. The list comes from
// projects.json, so a new project is monitored as soon as it is added there.

import fs from "node:fs";
import { pathToFileURL } from "node:url";

const PORTFOLIO = "https://ai.asharfarooq.xyz";
// Sites worth watching that aren't gallery entries
const EXTRA = [{ id: "main-site", name: "asharfarooq.xyz", url: "https://asharfarooq.xyz/" }];
const KEEP_DAYS = 90;
const TRIES = 3;
const WAIT_MS = 10_000;
const TIMEOUT_MS = 20_000;

export function targets(projects) {
  const list = EXTRA.map((t) => ({ ...t, group: "sites" }));
  for (const p of projects) {
    if (!p.url) continue;
    const hosted = p.url.startsWith("/p/");
    if (!hosted && new URL(p.url).hostname === "github.com") continue; // a file on GitHub, not a site
    list.push({ id: p.id, name: p.title, url: hosted ? PORTFOLIO + p.url : p.url, group: p.id === "this-site" || hosted ? "pages" : "sites" });
  }
  return list;
}

/** up: it loaded. down: an error or no answer. blocked: it answered, but refused the checker. */
export function classify(code) {
  if (code >= 200 && code < 400) return "up";
  if (code === 401 || code === 403 || code === 429) return "blocked";
  return "down";
}

async function once(target) {
  const started = performance.now();
  try {
    const res = await fetch(target.url, {
      // Pages on this portfolio are static files, so the headers are enough
      method: target.group === "pages" ? "HEAD" : "GET",
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "ashar-status-check (+https://ai.asharfarooq.xyz/p/status/)" },
    });
    const ms = Math.round(performance.now() - started);
    await res.body?.cancel();
    return { state: classify(res.status), code: res.status, ms };
  } catch (e) {
    return { state: "down", code: 0, ms: null, error: e.cause?.code || e.name };
  }
}

/** A failure only counts if it happens three times in a row, so one dropped request isn't an outage. */
export async function check(target, { attempt = once, wait = WAIT_MS } = {}) {
  let result;
  for (let i = 0; i < TRIES; i++) {
    if (i) await new Promise((r) => setTimeout(r, wait));
    result = await attempt(target);
    if (result.state !== "down") break;
  }
  return { ...target, ...result };
}

/** If nothing at all is up, the checker's own network is the likely problem. */
export const checkerFailed = (results) => !results.some((r) => r.state === "up");

/** Add one round of results to the saved history. days: [date, checks, checks that were up]. */
export function record(prev, results, now) {
  const today = now.toISOString().slice(0, 10);
  const oldest = new Date(now - (KEEP_DAYS - 1) * 864e5).toISOString().slice(0, 10);
  const before = new Map((prev?.sites || []).map((s) => [s.id, s]));
  const sites = results.map(({ id, name, url, group, state, code, ms }) => {
    const old = before.get(id);
    const days = (old?.days || []).filter(([d]) => d >= oldest).map((d) => [...d]);
    if (state !== "blocked") {
      let day = days.at(-1);
      if (day?.[0] !== today) days.push((day = [today, 0, 0]));
      day[1]++;
      if (state === "up") day[2]++;
    }
    return { id, name, url, group, state, code, ms, since: old?.state === state ? old.since : now.toISOString(), days };
  });
  return { updated: now.toISOString(), started: prev?.started || now.toISOString(), sites };
}

async function main() {
  const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
  const projects = JSON.parse(fs.readFileSync(new URL("../../projects.json", import.meta.url), "utf8"));
  const queue = targets(projects);
  const results = new Array(queue.length);
  let next = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (next < queue.length) {
      const i = next++;
      results[i] = await check(queue[i]);
    }
  }));
  for (const r of results) console.log(`${r.state.padEnd(7)} ${String(r.code).padEnd(3)} ${String(r.ms ?? "-").padStart(5)} ms  ${r.url}${r.error ? `  ${r.error}` : ""}`);
  if (checkerFailed(results)) {
    console.error("Nothing answered, so this looks like a problem with the checker. Not saving this round.");
    process.exit(1);
  }
  const out = arg("--out");
  if (!out) return;
  const prevFile = arg("--prev");
  const prev = prevFile && fs.existsSync(prevFile) ? JSON.parse(fs.readFileSync(prevFile, "utf8")) : null;
  fs.writeFileSync(out, JSON.stringify(record(prev, results, new Date())) + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
