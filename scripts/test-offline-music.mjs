import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const site = new URL("../p/offline-music/", import.meta.url);
const tracks = JSON.parse(readFileSync(new URL("tracks.json", site), "utf8"));
const worker = readFileSync(new URL("sw.js", site), "utf8");
const app = readFileSync(new URL("app.js", site), "utf8");
const scope = "https://example.com/p/offline-music/";

async function setupPlayer(localStorage, audio = {}) {
  class Element {
    children = [];
    dataset = {};
    attributes = new Map();
    events = new Map();
    style = { setProperty() {} };
    classList = { add() {}, toggle() {} };
    value = "";
    addEventListener(type, fn) { this.events.set(type, fn); }
    click() { this.events.get("click")(); }
    setAttribute(key, value) { this.attributes.set(key, String(value)); }
    getAttribute(key) { return this.attributes.get(key); }
    removeAttribute(key) { this.attributes.delete(key); }
    get firstElementChild() { return this.children[0]; }
    append(...elements) { this.children.push(...elements); }
    replaceChildren(...elements) { this.children = elements; }
    add(option) { this.append(option); }
  }
  const elements = new Map([["audio", Object.assign(new Element(), audio)]]);
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const tabs = [Object.assign(new Element(), { dataset: { library: "all" } }),
    Object.assign(new Element(), { dataset: { library: "liked" } })];
  await vm.runInNewContext(`(async () => { ${app} })()`, {
    document: { getElementById: element, querySelectorAll: () => tabs, createElement: () => new Element() },
    fetch: async () => Response.json(tracks.slice(0, 2)),
    navigator: {}, localStorage, Option: Element, HTMLMediaElement: { NETWORK_NO_SOURCE: 3 },
  });
  return { element, tabs };
}

function setup({ audio = [], fail = false } = {}) {
  const handlers = {};
  const files = tracks.slice(0, 2).map(({ file }) => new URL(file, scope).href);
  const stored = new Map(audio.map((i) => [files[i], new Response("0123456789", { headers: { "Content-Type": "audio/mpeg" } })]));
  vm.runInNewContext(worker, {
    self: { registration: { scope }, addEventListener: (type, fn) => { handlers[type] = fn; } },
    URL, Response,
    caches: {
      open: async (key) => key.includes("shell") ? { match: async () => Response.json(tracks.slice(0, 2)) } : {
        match: async (url) => stored.get(url)?.clone(),
        keys: async () => [...stored.keys()].map((url) => new Request(url)),
        put: async (url, response) => { stored.set(url, response); },
      },
    },
    fetch: async () => {
      if (fail) throw new Error("offline");
      return new Response("downloaded");
    },
  });
  return {
    fetchAudio(i, range) {
      const request = new Request(files[i], { headers: range ? { Range: range } : {} });
      return new Promise((resolve) => handlers.fetch({ request, respondWith: resolve }));
    },
    async offlineCommand(data) {
      const messages = [];
      const port = { postMessage: (message) => messages.push(structuredClone(message)), close() {} };
      await new Promise((waitUntil) => handlers.message({ data, ports: [port], waitUntil }));
      return messages;
    },
  };
}

test("one tab does not overwrite favorites added since it loaded", async () => {
  let stored = null;
  const storage = { getItem: () => stored, setItem: (_, value) => { stored = value; } };
  const first = await setupPlayer(storage);
  const second = await setupPlayer(storage);
  first.element("tracks").children[0].children[2].click();
  second.element("tracks").children[1].children[2].click();
  assert.deepEqual(JSON.parse(stored), [tracks[0].id, tracks[1].id]);
  first.element("tracks").children[0].children[2].click();
  assert.deepEqual(JSON.parse(stored), [tracks[1].id]);
});

test("favorites still toggle in memory when storage rejects writes", async () => {
  const { element } = await setupPlayer({
    getItem: () => null,
    setItem() { throw new Error("storage blocked"); },
  });
  const [first, second] = element("tracks").children.map((row) => row.children[2]);
  first.click();
  second.click();
  first.click();
  assert.equal(first.getAttribute("aria-pressed"), "false");
  assert.equal(second.getAttribute("aria-pressed"), "true");
});

test("retrying playback reloads a failed or unavailable source, but does not reload healthy audio", async () => {
  const calls = [];
  const { element } = await setupPlayer({ getItem: () => null }, {
    paused: true, networkState: 1,
    load() { calls.push("load"); this.networkState = 1; this.error = null; },
    async play() { calls.push("play"); },
  });
  const audio = element("audio");
  element("play").click();
  audio.error = { code: 2 };
  element("play").click();
  audio.networkState = 3;
  element("play").click();
  assert.deepEqual(calls, ["play", "load", "play", "load", "play"]);
  assert.equal(audio.src, tracks[0].file);
});

test("previous, next and autoplay stay inside the active track list", async () => {
  const { element, tabs } = await setupPlayer({ getItem: () => null }, { currentTime: 0, async play() {} });
  const audio = element("audio");
  tabs[1].click();
  element("prev").click();
  element("next").click();
  assert.equal(audio.src, undefined);

  tabs[0].click();
  element("next").click();
  assert.equal(audio.src, tracks[0].file);
  element("next").click();
  assert.equal(audio.src, tracks[1].file);

  const search = element("search");
  search.value = "no matching song";
  search.events.get("input")();
  element("prev").click();
  element("next").click();
  audio.events.get("ended")();
  assert.equal(audio.src, tracks[1].file);
});

test("the collection has 30 distinct local recordings with catalog credits", () => {
  assert.equal(tracks.length, 30);
  for (const key of ["id", "file", "source"]) assert.equal(new Set(tracks.map((track) => track[key])).size, 30);
  for (const track of tracks) {
    assert.ok(track.title && track.artist && track.year < 1923 && track.genre && track.duration > 0 && track.notes);
    assert.match(track.source, /^https:\/\/www\.loc\.gov\/item\/jukebox-\d+\/$/);
    assert.match(track.file, /^\.\/audio\/[a-z0-9-]+\.mp3$/);
    assert.ok(existsSync(new URL(track.file, site)));
    if (track.lyrics) assert.ok(track.lyricsSource && track.lyricsLabel);
  }
});

test("saved audio supports full, bounded, open-ended, suffix and invalid ranges without networking", async () => {
  const { fetchAudio } = setup({ audio: [0], fail: true });
  assert.equal(await (await fetchAudio(0)).text(), "0123456789");
  for (const [range, contents, expectedRange] of [
    ["bytes=2-4", "234", "bytes 2-4/10"],
    ["bytes=8-", "89", "bytes 8-9/10"],
    ["bytes=-2", "89", "bytes 8-9/10"],
  ]) {
    const response = await fetchAudio(0, range);
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("Content-Range"), expectedRange);
    assert.equal(await response.text(), contents);
  }
  assert.equal((await fetchAudio(0, "bytes=10-")).status, 416);
  await assert.rejects(fetchAudio(1), /offline/);
});

test("offline download reports progress, resumes saved tracks, and reports failures", async () => {
  const { offlineCommand, fetchAudio } = setup({ audio: [0] });
  assert.deepEqual(await offlineCommand("status"), [{ count: 1, total: 2, done: true }]);
  assert.deepEqual(await offlineCommand("save"), [
    { count: 1, total: 2 }, { count: 2, total: 2 }, { count: 2, total: 2, done: true },
  ]);
  assert.equal(await (await fetchAudio(1)).text(), "downloaded");
  const empty = setup({ fail: true });
  assert.deepEqual(await empty.offlineCommand("status"), [{ count: 0, total: 2, done: true }]);
  assert.deepEqual(await empty.offlineCommand("save"), [
    { count: 0, total: 2 }, { count: 0, total: 2, error: true, done: true },
  ]);
});
