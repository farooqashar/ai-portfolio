import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import * as kitchen from "./kitchen.mjs";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const app = readFileSync(new URL("./app.js", import.meta.url), "utf8").replace(/^import[\s\S]*?from\s+"\.\/kitchen\.mjs";\n/, "");
const recipes = JSON.parse(readFileSync(new URL("./recipes.json", import.meta.url), "utf8"));
const FAV_STORAGE_KEY = "prompt-kitchen:favorites:v1";

function createStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.hasOwn(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
  };
}

function matchesSelector(node, selector) {
  return selector.split(",").map((part) => part.trim()).some((part) => {
    if (part.startsWith("[name=\"")) return node.name === part.slice(7, -2);
    if (part.startsWith("#")) return node.id === part.slice(1);
    if (part.startsWith(".")) return String(node.className || "").split(/\s+/).includes(part.slice(1));
    return node.tagName === part.toUpperCase();
  });
}

function createNode(tagName = "div") {
  const listeners = new Map();
  const node = {
    tagName: tagName.toUpperCase(),
    id: "",
    name: "",
    className: "",
    value: "",
    hidden: false,
    open: false,
    disabled: false,
    textContent: "",
    innerHTML: "",
    href: "",
    target: "",
    rel: "",
    type: "",
    placeholder: "",
    rows: 0,
    htmlFor: "",
    dataset: {},
    attributes: {},
    children: [],
    parentElement: null,
    style: { setProperty() {} },
    classList: {
      tokens: new Set(),
      add(...names) { names.forEach((name) => this.tokens.add(name)); node.className = [...this.tokens].join(" "); },
      remove(...names) { names.forEach((name) => this.tokens.delete(name)); node.className = [...this.tokens].join(" "); },
      toggle(name, force) {
        const on = force === undefined ? !this.tokens.has(name) : Boolean(force);
        if (on) this.add(name);
        else this.remove(name);
        return on;
      },
      contains(name) { return this.tokens.has(name); },
    },
    setAttribute(name, value) {
      this.attributes[name] = String(value);
      if (name === "id") this.id = String(value);
    },
    getAttribute(name) {
      return this.attributes[name];
    },
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(handler);
    },
    dispatch(type, event = {}) {
      const payload = {
        type,
        target: this,
        defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() {},
        ...event,
      };
      for (const handler of listeners.get(type) || []) handler(payload);
      return payload;
    },
    click() {
      return this.dispatch("click");
    },
    append(...nodes) {
      for (const child of nodes) this.appendChild(child);
    },
    appendChild(child) {
      if (child.tagName === "FRAGMENT") {
        for (const nested of [...child.children]) this.appendChild(nested);
        child.children = [];
        return child;
      }
      if (child.parentElement) child.parentElement.removeChild(child);
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    removeChild(child) {
      this.children = this.children.filter((item) => item !== child);
      child.parentElement = null;
      return child;
    },
    replaceChildren(...nodes) {
      for (const child of this.children) child.parentElement = null;
      this.children = [];
      this.append(...nodes);
    },
    remove() {
      this.parentElement?.removeChild(this);
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      const found = [];
      const visit = (current) => {
        for (const child of current.children || []) {
          if (matchesSelector(child, selector)) found.push(child);
          visit(child);
        }
      };
      visit(this);
      return found;
    },
    focus() { this.focused = true; },
    select() { this.selected = true; },
    showModal() { this.open = true; },
    close() { this.open = false; },
  };
  return node;
}

async function loadKitchen({ favorites = [], clipboard, execCommand = () => false } = {}) {
  const elements = new Map();
  for (const tag of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    const node = createNode(tag[0].match(/^<([a-z0-9]+)/i)?.[1] || "div");
    node.id = tag[1];
    if (/\bhidden\b/.test(tag[0])) node.hidden = true;
    elements.set(tag[1], node);
  }

  const body = createNode("body");
  body.appendChild(elements.get("toast"));
  const storage = createStorage(
    favorites.length ? { [FAV_STORAGE_KEY]: JSON.stringify(favorites) } : {}
  );
  const windowListeners = new Map();
  const documentListeners = new Map();
  const opened = [];

  const document = {
    body,
    activeElement: null,
    getElementById: (id) => elements.get(id) || null,
    createElement: (tag) => createNode(tag),
    createDocumentFragment: () => createNode("fragment"),
    createTextNode: (text) => ({ tagName: "#TEXT", textContent: String(text), children: [] }),
    addEventListener(type, handler) {
      if (!documentListeners.has(type)) documentListeners.set(type, []);
      documentListeners.get(type).push(handler);
    },
    execCommand,
  };

  const context = {
    ...kitchen,
    console,
    document,
    localStorage: storage,
    location: { origin: "https://ai.asharfarooq.xyz", pathname: "/p/prompt-kitchen/", search: "", hash: "" },
    history: { replaceState(_state, _title, url) { context.location.hash = String(url).includes("#") ? `#${String(url).split("#")[1]}` : ""; } },
    navigator: { clipboard },
    fetch: async () => ({ ok: true, json: async () => recipes }),
    setTimeout,
    clearTimeout,
    window: {
      open(url) { opened.push(url); },
      addEventListener(type, handler) {
        if (!windowListeners.has(type)) windowListeners.set(type, []);
        windowListeners.get(type).push(handler);
      },
    },
  };
  context.window.location = context.location;
  vm.runInNewContext(app, context);
  for (let i = 0; i < 20 && elements.get("recipe-grid").children.length === 0; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  assert.ok(elements.get("recipe-grid").children.length > 0, "recipes failed to render");

  const storedFavorites = () => JSON.parse(storage.getItem(FAV_STORAGE_KEY) || "[]");
  const card = (id) => elements.get("recipe-grid").children.find((item) => item.dataset.id === id);
  const favoriteButton = (id) => card(id).querySelector(".fav-btn");

  return {
    elements,
    body,
    storage,
    opened,
    storedFavorites,
    favoriteButton,
    async emitStorage(value) {
      storage.setItem(FAV_STORAGE_KEY, JSON.stringify(value));
      for (const handler of windowListeners.get("storage") || []) {
        handler({ key: FAV_STORAGE_KEY });
      }
    },
  };
}

test("toggling a favorite merges ids saved by another tab", async () => {
  const ui = await loadKitchen({ favorites: ["socratic-tutor"] });
  ui.storage.setItem(FAV_STORAGE_KEY, JSON.stringify(["socratic-tutor", "root-cause-debugger"]));

  ui.favoriteButton("sql-query-craftsman").click();

  assert.deepEqual(ui.storedFavorites().sort(), [
    "root-cause-debugger",
    "socratic-tutor",
    "sql-query-craftsman",
  ]);
  assert.equal(ui.elements.get("fav-count").textContent, "3");
});

test("removing a favorite keeps ids saved by another tab", async () => {
  const ui = await loadKitchen({ favorites: ["socratic-tutor"] });
  ui.storage.setItem(FAV_STORAGE_KEY, JSON.stringify(["socratic-tutor", "root-cause-debugger"]));

  ui.favoriteButton("socratic-tutor").click();

  assert.deepEqual(ui.storedFavorites(), ["root-cause-debugger"]);
  assert.equal(ui.elements.get("fav-count").textContent, "1");
});

test("a storage event from another tab refreshes the favorites count", async () => {
  const ui = await loadKitchen({ favorites: ["socratic-tutor"] });
  assert.equal(ui.elements.get("fav-count").textContent, "1");
  await ui.emitStorage(["socratic-tutor", "root-cause-debugger"]);
  assert.equal(ui.elements.get("fav-count").textContent, "2");
});

test("copy reports failure when clipboard write and the fallback both fail", async () => {
  const ui = await loadKitchen({
    clipboard: { writeText: async () => { throw new Error("denied"); } },
    execCommand: () => false,
  });
  ui.elements.get("recipe-grid").children[0].click();
  assert.equal(ui.elements.get("workbench").open, true);
  await ui.elements.get("wb-copy").dispatch("click");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.match(ui.elements.get("toast").textContent, /Couldn't copy automatically/);
  assert.doesNotMatch(ui.elements.get("toast").textContent, /copied to clipboard/i);
});

test("successful clipboard writes still report a copied prompt", async () => {
  let copied = "";
  const ui = await loadKitchen({
    clipboard: { writeText: async (text) => { copied = text; } },
  });
  ui.elements.get("recipe-grid").children[0].click();
  assert.equal(ui.elements.get("workbench").open, true);
  await ui.elements.get("wb-copy").dispatch("click");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(copied.includes("{document_type}"));
  assert.match(ui.elements.get("toast").textContent, /Copied/);
});

test("the workbench slot form does not submit on Enter", async () => {
  const ui = await loadKitchen();
  const event = ui.elements.get("wb-slot-form").dispatch("submit");
  assert.equal(event.defaultPrevented, true);
});

test("toasts mount inside the open workbench dialog", async () => {
  const ui = await loadKitchen({
    clipboard: { writeText: async () => {} },
  });
  ui.elements.get("recipe-grid").children[0].click();
  assert.equal(ui.elements.get("workbench").open, true);
  await ui.elements.get("wb-copy").dispatch("click");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(ui.elements.get("toast").parentElement, ui.elements.get("workbench"));
});
