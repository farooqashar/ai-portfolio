#!/usr/bin/env node
// Refresh snapshot.json, which the page falls back to when GitHub doesn't answer.
//
//   node p/control-panel/update.mjs
//
// Set GITHUB_TOKEN if you hit the limit for anonymous requests.

import fs from "node:fs";
import { MERGED_URL, OPEN_URL, toPanel } from "./data.mjs";

const headers = { accept: "application/vnd.github+json" };
if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
const get = async (url) => {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${url}`);
  return res.json();
};
const panel = toPanel(await get(OPEN_URL), await get(MERGED_URL));
fs.writeFileSync(new URL("snapshot.json", import.meta.url), JSON.stringify(panel, null, 1) + "\n");
console.log(`${panel.openTotal} open, ${panel.mergedTotal} merged.`);
