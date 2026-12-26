import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { search, slug } from "./search.mjs";

const { topics, terms } = JSON.parse(readFileSync(new URL("terms.json", import.meta.url), "utf8"));

test("every word is complete, in a known topic and has its own link", () => {
  const ids = new Set(topics.map((t) => t.id));
  for (const t of terms) {
    for (const field of ["term", "means", "example"]) assert.ok(t[field]?.trim(), `${t.term}: ${field}`);
    assert.ok(ids.has(t.topic), `${t.term}: topic ${t.topic}`);
  }
  assert.equal(new Set(terms.map(slug)).size, terms.length);
  assert.ok(!terms.map(slug).some((id) => ["search", "chips", "status", "service", "list"].includes(id)));
});

test("search finds words by name, short form and other names first", () => {
  const first = (q) => search(terms, q)[0]?.term;
  assert.equal(first("PaaS"), "Platform as a service");
  assert.equal(first("platform as a service"), "Platform as a service");
  assert.equal(first("agentic workflow"), "Agentic workflow");
  assert.equal(first("function calling"), "Tool use");
  assert.equal(first("ci/cd"), "Continuous integration and delivery");
  assert.equal(first("ai"), "Artificial intelligence");
});

test("search finds hyphenated and spaced spellings", () => {
  for (const q of ["front-end", "front end"]) assert.equal(search(terms, q)[0]?.term, "Frontend");
  for (const q of ["back-end", "back end"]) assert.equal(search(terms, q)[0]?.term, "Backend");
});

test("search puts names starting with the query before later-word matches", () => {
  const found = search(terms, "context").map((t) => t.term);
  assert.deepEqual(found.slice(0, 3), ["Context engineering", "Context window", "Model Context Protocol"]);
});

test("search respects the topic and handles empty or unknown input", () => {
  assert.equal(search(terms, "").length, terms.length);
  assert.ok(search(terms, "", "cloud").every((t) => t.topic === "cloud"));
  assert.deepEqual(search(terms, "PaaS", "agents"), []);
  assert.deepEqual(search(terms, "zzzz"), []);
  assert.deepEqual(search(terms, "??"), []);
});
