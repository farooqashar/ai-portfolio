#!/usr/bin/env node
// Rebuild index.html from data.json and template.html.
//
//   npm pack us-atlas@3.0.1 && tar xzf us-atlas-3.0.1.tgz     (anywhere outside this repo)
//   node p/friends-map/build.mjs <path to that package folder>
//
// The maps are drawn once here, so the page itself needs no map library.
// Keep every count in data.json at 3 or more: this page is public.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const d3 = require("../travel-map/d3.min.js");
const topojson = require("../travel-map/topojson.min.js");
const atlas = process.argv[2];
if (!atlas) {
  console.error("Usage: node p/friends-map/build.mjs <us-atlas package folder>");
  process.exit(1);
}
const load = (f) => JSON.parse(fs.readFileSync(path.join(atlas, f), "utf8"));
const us = load("states-10m.json");
const counties = load("counties-10m.json");
const data = JSON.parse(fs.readFileSync(path.join(here, "data.json"), "utf8"));

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const rows = data.regions.flatMap((r) => r.rows);
const cities = rows.filter((r) => r.at);
const get = (name) => cities.find((c) => c.name === name);
const sum = (list) => list.reduce((t, r) => t + r.n, 0);
const f1 = (n) => n.toFixed(1);

// ---- Country map: nearby cities merge into one bubble ----
const W = 1040, H = 600;
const states = topojson.feature(us, us.objects.states);
const projection = d3.geoAlbersUsa().fitExtent([[10, 10], [W - 100, H - 10]], states);
const geo = d3.geoPath(projection).digits(1);
const radius = (n) => 3.4 * Math.sqrt(n);

const metros = [
  { label: "Boston & Cambridge", of: ["Cambridge, MA", "Boston, MA"], side: "end", dx: -46, dy: -30, major: true },
  { label: "New York area", of: ["New York, NY", "Huntington, NY", "Huntington Station, NY", "Brooklyn, NY", "Melville, NY", "Jersey City, NJ"], side: "end", dx: 155, dy: 24, major: true },
  { label: "Bay Area", of: ["San Francisco, CA", "Palo Alto, CA", "Mountain View, CA", "San Jose, CA"], side: "start", dx: 22, dy: -10, major: true },
  { label: "Houston area", of: ["Houston, TX", "Katy, TX"], side: "start", dx: 16, dy: 5, major: true },
  { label: "Los Angeles", of: ["Los Angeles, CA"], side: "start", dx: 14, dy: 3, major: true },
  { label: "San Diego", of: ["San Diego, CA"], side: "end", dx: -12, dy: 8 },
  { label: "Seattle", of: ["Seattle, WA"], side: "start", dx: 14, dy: 5, major: true },
  { label: "Phoenix", of: ["Phoenix, AZ"], side: "start", dx: 11, dy: 12 },
  { label: "Austin", of: ["Austin, TX"], side: "end", dx: -12, dy: 9 },
  { label: "Chicago", of: ["Chicago, IL"], side: "end", dx: -14, dy: 5, major: true },
  { label: "Philadelphia", of: ["Philadelphia, PA"], side: "end", dx: -12, dy: 0 },
  { label: "Miami", of: ["Miami, FL"], side: "end", dx: -12, dy: 5, major: true },
];
const placed = metros.flatMap((m) => m.of);
if (placed.length !== cities.length || new Set(placed).size !== cities.length) throw new Error("Every city must be in exactly one bubble on the country map.");

const bubble = (x, y, r, title, cls = "city") => `<circle class="${cls}" cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}"><title>${esc(title)}</title></circle>`;
const label = (x, y, m, name, n) => `<text class="${m.major ? "major" : "minor"}" x="${f1(x + m.dx)}" y="${f1(y + m.dy)}" text-anchor="${m.side}">${esc(name)} <tspan>${n}</tspan></text>`;

// State-level counts sit near the middle of the state, never on a real place.
const nudge = { "New York": [-14, -6], Massachusetts: [68, 12], "New Jersey": [30, 26], Michigan: [16, 34], Florida: [6, -4], California: [6, 22], Maryland: [-2, -4], Texas: [-22, -14], Arizona: [24, -24], Virginia: [6, 4] };
// These two sit outside their state to stay clear of the big bubbles, so they get a line and a name.
const leaders = { Massachusetts: "MA", "New Jersey": "NJ" };
const stateMarks = rows.filter((r) => r.state).map((r) => {
  const [cx, cy] = geo.centroid(states.features.find((s) => s.properties.name === r.state));
  const [dx, dy] = nudge[r.state] ?? [0, 0];
  const x = cx + dx, y = cy + dy;
  const abbr = leaders[r.state];
  return (abbr ? `<path class="leader" d="M${f1(cx)},${f1(cy)}L${f1(x)},${f1(y)}"/>` : "") +
    bubble(x, y, abbr ? 16 : Math.max(radius(r.n), 9), `${r.name}: ${r.n}`, abbr ? "state solid" : "state") +
    `<text class="count" x="${f1(x)}" y="${f1(y + 4)}">${abbr ? abbr + " " : ""}${r.n}</text>`;
}).join("\n");

const metroMarks = metros.map((m) => {
  const list = m.of.map(get);
  const n = sum(list);
  const [x, y] = projection([sum(list.map((c) => ({ n: c.at[0] * c.n }))) / n, sum(list.map((c) => ({ n: c.at[1] * c.n }))) / n]);
  return { n, svg: bubble(x, y, radius(n), `${m.label}: ${n}`), text: label(x, y, m, m.label, n) };
}).sort((a, b) => b.n - a.n);

const country = `<svg class="map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of the United States with a circle on each city, sized by number of friends. The largest are Boston and Cambridge, then New York and Long Island. The table below has every count.">
<path class="land" d="${geo(topojson.merge(us, us.objects.states.geometries))}"/>
<path class="line" d="${geo(topojson.mesh(us, us.objects.states, (a, b) => a !== b))}"/>
${metroMarks.map((m) => m.svg).join("\n")}
${stateMarks}
${metroMarks.map((m) => m.text).join("\n")}
</svg>`;

// ---- Close-ups: one bubble per city ----
const PW = 400, PH = 260;
function closeup({ title, center, km, places, k, alt }) {
  const proj = d3.geoMercator().center(center).translate([PW / 2, PH / 2]).scale((PW / km) * 6371 * Math.cos((center[1] * Math.PI) / 180)).clipExtent([[0, 0], [PW, PH]]);
  const p = d3.geoPath(proj).digits(1);
  const list = places.map((q) => ({ ...q, ...get(q.name) })).sort((a, b) => b.n - a.n);
  return `<figure><svg viewBox="0 0 ${PW} ${PH}" role="img" aria-label="${esc(alt)}">
<path class="land" d="${p(topojson.merge(counties, counties.objects.counties.geometries))}"/>
<path class="line" d="${p(topojson.mesh(counties, counties.objects.counties, (a, b) => a !== b))}"/>
${list.map((c) => bubble(...proj(c.at), k * Math.sqrt(c.n), `${c.name}: ${c.n}`)).join("\n")}
${list.map((c) => label(...proj(c.at), c, c.name.replace(/, \w\w$/, ""), c.n)).join("\n")}
</svg><figcaption>${esc(title)} <b>${sum(list)}</b></figcaption></figure>`;
}
const closeups = [
  closeup({ title: "Boston & Cambridge", center: [-71.07, 42.355], km: 45, k: 3.2, alt: "Close-up of Boston and Cambridge.", places: [
    { name: "Cambridge, MA", side: "end", dx: -38, dy: -10, major: true }, { name: "Boston, MA", side: "start", dx: 21, dy: 10, major: true }] }),
  closeup({ title: "New York & Long Island", center: [-73.72, 40.77], km: 84, k: 5, alt: "Close-up of New York City and western Long Island.", places: [
    { name: "New York, NY", side: "start", dx: 36, dy: -8, major: true }, { name: "Brooklyn, NY", side: "start", dx: 14, dy: 8, major: true },
    { name: "Jersey City, NJ", side: "middle", dx: 0, dy: 25, major: true }, { name: "Huntington, NY", side: "middle", dx: -4, dy: -24, major: true },
    { name: "Huntington Station, NY", side: "end", dx: -20, dy: 12, major: true }, { name: "Melville, NY", side: "end", dx: -14, dy: 12, major: true }] }),
  closeup({ title: "Bay Area", center: [-122.16, 37.56], km: 100, k: 5, alt: "Close-up of the San Francisco Bay Area.", places: [
    { name: "San Francisco, CA", side: "start", dx: 22, dy: 0, major: true }, { name: "Palo Alto, CA", side: "end", dx: -16, dy: 2, major: true },
    { name: "Mountain View, CA", side: "end", dx: -10, dy: 22, major: true }, { name: "San Jose, CA", side: "start", dx: 16, dy: 5, major: true }] }),
].join("\n");

// ---- Lists ----
const regions = data.regions.map((r) => ({ ...r, n: sum(r.rows) }));
const max = Math.max(...regions.map((r) => r.n));
const bars = [...regions].sort((a, b) => b.n - a.n).map((r) => `<li><span>${esc(r.name)}</span><i style="--w:${f1((r.n / max) * 100)}%"></i><b>${r.n}</b></li>`).join("\n");
const abroad = regions.filter((r) => r.abroad).map((r) => `<li><b>${r.n}</b> ${esc(r.name)}</li>`).join("\n");
const table = regions.filter((r) => !r.abroad).map((r) => `<tbody><tr><th scope="rowgroup" colspan="2">${esc(r.name)}</th></tr>
${r.rows.map((c) => `<tr><td>${esc(c.name)}</td><td>${c.n}</td></tr>`).join("\n")}</tbody>`).join("\n");

const fill = { COUNTRY: country, CLOSEUPS: closeups, BARS: bars, ABROAD: abroad, TABLE: table, LOCATED: data.located, CITIES: data.namedCities, SHARE: data.locatedShare, UNPLACED: data.unplaced, SNAPSHOT: data.snapshot };
const html = fs.readFileSync(path.join(here, "template.html"), "utf8").replace(/\{\{([A-Z]+)\}\}/g, (_, k) => {
  if (!(k in fill)) throw new Error(`Unknown placeholder ${k}`);
  return fill[k];
});
fs.writeFileSync(path.join(here, "index.html"), html);
console.log(`Wrote index.html (${Math.round(html.length / 1024)} KB)`);
