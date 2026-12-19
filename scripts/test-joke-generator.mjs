// Dependency-free behavior checks; run with node scripts/test-joke-generator.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const site = new URL("../p/joke-generator/", import.meta.url);
const html = readFileSync(new URL("index.html", site), "utf8");
const data = readFileSync(new URL("jokes.js", site), "utf8");
const app = readFileSync(new URL("app.js", site), "utf8");

function load(clipboard) {
  const elements = new Map();
  function element(attributes) {
    return {
      textContent: "", hidden: /\bhidden\b/.test(attributes), disabled: /\bdisabled\b/.test(attributes),
      dataset: {}, attributes: {}, handlers: {}, classList: { toggle() {} },
      setAttribute(name, value) { this.attributes[name] = value; },
      addEventListener(name, callback) { this.handlers[name] = callback; },
      click() { if (!this.disabled) return this.handlers.click?.(); },
      showModal() { this.open = true; }, focus() { this.focused = true; }, select() { this.selected = true; }
    };
  }
  for (const tag of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) elements.set(tag[1], element(tag[0]));
  const filters = [...html.matchAll(/<button[^>]+data-category="([^"]+)"[^>]*>/g)].map((tag) => {
    const item = element(tag[0]);
    item.dataset.category = tag[1];
    return item;
  });
  elements.get("categories").querySelectorAll = () => filters;
  const context = vm.createContext({
    navigator: { clipboard },
    document: { querySelector(selector) {
      assert.ok(elements.has(selector.slice(1)), `Missing HTML target: ${selector}`);
      return elements.get(selector.slice(1));
    } }
  });
  vm.runInContext(data, context);
  vm.runInContext(app, context);
  return {
    get: (id) => elements.get(id),
    filter: (category) => filters.find((item) => item.dataset.category === category),
    jokes: vm.runInContext("JOKES", context)
  };
}

test("the local collection has 40 complete, unique jokes in four categories", () => {
  const { jokes } = load();
  assert.equal(jokes.length, 40);
  assert.equal(new Set(jokes.map((joke) => joke.setup)).size, jokes.length);
  for (const category of ["dad", "tech", "wordplay", "everyday"]) {
    assert.equal(jokes.filter((joke) => joke.category === category).length, 10);
  }
  for (const joke of jokes) {
    assert.ok(joke.setup.trim());
    assert.ok(joke.punchline.trim());
  }
});

test("all categories exhaust before repeating and never repeat across round boundaries", () => {
  for (let attempt = 0; attempt < 10; attempt++) {
    for (const category of ["all", "dad", "tech", "wordplay", "everyday"]) {
      const ui = load();
      ui.filter(category).click();
      const expected = ui.jokes.filter((joke) => category === "all" || joke.category === category);
      const seen = new Set();
      for (let i = 0; i < expected.length; i++) {
        const setup = ui.get("setup").textContent;
        assert.ok(expected.some((joke) => joke.setup === setup));
        assert.ok(!seen.has(setup), `Repeat in ${category}: ${setup}`);
        seen.add(setup);
        assert.equal(ui.get("progress").textContent, `${String(i + 1).padStart(2, "0")} / ${expected.length}`);
        ui.get("next").click();
        assert.notEqual(ui.get("setup").textContent, setup);
      }
      assert.equal(ui.get("progress").textContent, `01 / ${expected.length}`);
    }
  }
});

test("revealing enables copying; next and category changes hide and clear the answer", () => {
  const ui = load();
  for (const advance of [() => ui.get("next").click(), () => ui.filter("tech").click()]) {
    assert.ok(ui.get("punchline-wrap").hidden);
    assert.equal(ui.get("punchline").textContent, "");
    assert.ok(ui.get("copy").disabled);
    ui.get("reveal").click();
    const joke = ui.jokes.find((joke) => joke.setup === ui.get("setup").textContent);
    assert.equal(ui.get("punchline").textContent, joke.punchline);
    assert.equal(ui.get("punchline-wrap").hidden, false);
    assert.equal(ui.get("reveal").attributes["aria-expanded"], "true");
    assert.equal(ui.get("copy").disabled, false);
    advance();
    assert.ok(ui.get("punchline-wrap").hidden);
    assert.equal(ui.get("reveal").attributes["aria-expanded"], "false");
    assert.equal(ui.get("punchline").textContent, "");
    assert.ok(ui.get("copy").disabled);
  }
  assert.equal(ui.filter("tech").attributes["aria-pressed"], "true");
  assert.equal(ui.filter("all").attributes["aria-pressed"], "false");
  const setup = ui.get("setup").textContent;
  ui.filter("tech").click();
  assert.equal(ui.get("setup").textContent, setup, "Reselecting the category must not reset its deck");
});

test("copying writes both lines and reports success", async () => {
  let copied;
  const ui = load({ writeText: async (text) => { copied = text; } });
  ui.get("reveal").click();
  await ui.get("copy").click();
  assert.equal(copied, `${ui.get("setup").textContent}\n\n${ui.get("punchline").textContent}`);
  assert.match(ui.get("status").textContent, /^Copied/);
});

test("unavailable or denied clipboard opens a selected manual-copy fallback", async () => {
  for (const clipboard of [undefined, { writeText: async () => { throw new Error("Permission denied"); } }]) {
    const ui = load(clipboard);
    ui.get("reveal").click();
    await ui.get("copy").click();
    assert.ok(ui.get("copy-dialog").open);
    assert.equal(ui.get("copy-text").value, `${ui.get("setup").textContent}\n\n${ui.get("punchline").textContent}`);
    assert.ok(ui.get("copy-text").focused && ui.get("copy-text").selected);
  }
});

test("a late clipboard failure cannot open a stale joke after advancing", async () => {
  let reject;
  const ui = load({ writeText: () => new Promise((resolve, fail) => { reject = fail; }) });
  ui.get("reveal").click();
  const copying = ui.get("copy").click();
  ui.get("next").click();
  reject(new Error("Permission denied"));
  await copying;
  assert.ok(!ui.get("copy-dialog").open);
  assert.equal(ui.get("status").textContent, "");
});
