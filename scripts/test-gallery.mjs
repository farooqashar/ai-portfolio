import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

async function gallery(projects) {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      elements.set(id, {
        value: "", children: [],
        addEventListener(event, handler) { this[event] = handler; },
      });
    }
    return elements.get(id);
  };
  const sort = element("sort");
  sort.value = "picked";
  const [, value, label] = html.match(/<option value="(recent)">([^<]+)<\/option>/);
  sort.selectedOptions = [{ text: label }];
  await vm.runInNewContext(app, {
    document: { getElementById: element },
    fetch: async () => {
      if (projects instanceof Error) throw projects;
      return { json: async () => projects };
    },
    window: { addEventListener() {} },
    location: { hash: "" },
    ResizeObserver: class { observe() {} },
    getComputedStyle: () => ({ gridTemplateColumns: "1fr" }),
  });
  const ids = () => [...element("grid").innerHTML.matchAll(/data-id="([^"]+)"/g)].map((match) => match[1]);
  const selectRecent = () => { sort.value = value; sort.change(); };
  return { element, ids, selectRecent };
}

test("Recently added sorts newest first without changing My picks or search", async () => {
  const { element, ids, selectRecent } = await gallery([
    { id: "old", title: "Old Atlas", addedAt: "2026-12-20T12:00:00.000Z", featured: true },
    { id: "new", title: "New Atlas", addedAt: "2026-12-20T12:01:00.000Z" },
    { id: "tie", title: "New Tool", addedAt: "2026-12-20T12:01:00.000Z" },
    { id: "undated", title: "Other" },
  ]);
  assert.deepEqual(ids(), ["old", "new", "tie", "undated"]);
  assert.match(element("grid").innerHTML, /<li class="featured">/);
  selectRecent();
  assert.deepEqual(ids(), ["new", "tie", "old", "undated"]);
  assert.doesNotMatch(element("grid").innerHTML, /<li class="featured">/);
  const search = element("search");
  search.value = "atlas";
  search.input();
  assert.deepEqual(ids(), ["new", "old"]);
  assert.match(element("results-status").textContent, /sorted Recently added/);
});

test("Recently added keeps an empty gallery empty", async () => {
  const { element, ids, selectRecent } = await gallery([]);
  selectRecent();
  assert.deepEqual(ids(), []);
  assert.equal(element("empty").hidden, false);
  assert.equal(element("results-status").textContent, "No projects");
});

test("a gallery load failure still shows the existing error", async () => {
  const { element, ids } = await gallery(new Error("offline"));
  assert.deepEqual(ids(), []);
  assert.equal(element("empty").hidden, false);
  assert.match(element("empty").textContent, /Projects couldn't load/);
});
