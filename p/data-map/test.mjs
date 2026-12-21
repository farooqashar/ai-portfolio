import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { filterSources, loadCatalog } from "./app.js";

const catalog = JSON.parse(readFileSync(new URL("./sources.json", import.meta.url), "utf8"));
const { categories, sources, lastUpdated } = catalog;
const byId = new Map(sources.map((source) => [source.id, source]));
const origin = "https://portfolio.example";

test("catalog has a valid date, seven categories, and unique, complete source records", () => {
  assert.match(lastUpdated, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(lastUpdated).toISOString().slice(0, 10), lastUpdated);
  assert.deepEqual(categories.map(({ name }) => name), [
    "Travel", "Reading", "Movies", "Food", "Life Log", "Tech", "Social",
  ]);
  const categoryIds = new Set(categories.map(({ id }) => id));
  assert.equal(categoryIds.size, categories.length);
  assert.equal(byId.size, sources.length);
  for (const category of categories) {
    for (const field of ["id", "name", "icon", "description"]) assert.ok(category[field]?.trim(), field);
    assert.ok(sources.some((source) => source.category === category.id), category.id);
  }
  for (const source of sources) {
    for (const field of ["id", "category", "name", "icon", "description", "sourceOfTruth"]) {
      assert.ok(source[field]?.trim(), `${source.id}: ${field}`);
    }
    if ("note" in source) assert.ok(source.note.trim(), source.id);
    assert.ok(categoryIds.has(source.category), source.id);
    assert.ok(Array.isArray(source.links), source.id);
  }
});

test("links are HTTPS or existing local routes and omit payment and phone services", () => {
  const blockedDomains = /(?:^|\.)(?:venmo\.com|zellepay\.com|cash\.app|cashapp\.com|paypal\.com|paypal\.me|whatsapp\.com|wa\.me)$/i;
  for (const source of sources) {
    for (const { label, url } of source.links) {
      assert.ok(label?.trim(), source.id);
      assert.match(url, /^(?:https:\/\/[^/]|\/(?![/\\]))/);
      const parsed = new URL(url, origin);
      assert.equal(parsed.protocol, "https:");
      assert.ok(!parsed.username && !parsed.password, url);
      assert.doesNotMatch(parsed.hostname, blockedDomains);
      if (parsed.origin === origin) {
        const directory = new URL(`../../${parsed.pathname.slice(1)}`, import.meta.url);
        assert.ok(existsSync(new URL("index.html", directory)), url);
      }
    }
  }
});

test("private records and profiles without a confirmed link remain unlinked", () => {
  for (const id of [
    "notion-travel", "goodreads", "letterboxd", "beli", "google-maps",
    "ashar-lists", "notion-tracker", "strava", "daylio", "dhikr", "quranly",
  ]) {
    assert.deepEqual(byId.get(id).links, [], id);
  }
});

test("search combines category, case-insensitive terms, notes, and profile links", () => {
  const ids = (category, query) => filterSources(catalog, category, query).map(({ id }) => id);
  assert.deepEqual(ids("all", "  FaROOQASHAR    LetterBOXD "), []);
  assert.deepEqual(ids("movies", "   "), ["letterboxd"]);
  assert.deepEqual(ids("travel", "NOTION ASEAN"), ["notion-travel"]);
  assert.deepEqual(ids("social", "ashar115"), ["instagram"]);
  assert.deepEqual(ids("reading", "Letterboxd"), []);
  assert.deepEqual(ids("all", "  "), sources.map(({ id }) => id));
});

test("empty catalogs return no results", () => {
  assert.deepEqual(filterSources({ categories, sources: [] }), []);
});

test("loading uses the site-local JSON and propagates HTTP, network, and JSON errors", async () => {
  const loaded = await loadCatalog(async (url) => {
    assert.equal(url.href, new URL("./sources.json", import.meta.url).href);
    return { ok: true, json: async () => catalog };
  });
  assert.deepEqual(loaded, catalog);
  await assert.rejects(loadCatalog(async () => ({ ok: false })), /Could not load the source list/);
  await assert.rejects(loadCatalog(async () => { throw new Error("offline"); }), /offline/);
  await assert.rejects(loadCatalog(async () => new Response("{")), SyntaxError);
});
