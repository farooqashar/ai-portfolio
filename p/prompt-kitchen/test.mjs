import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  CATEGORIES,
  CATEGORY_IDS,
  VOCAB_BASE,
  analyzePrompt,
  buildLaunchTarget,
  extractSlots,
  filterRecipes,
  getMissingSlots,
  renderPrompt,
  vocabUrl,
} from "./kitchen.mjs";

const recipes = JSON.parse(readFileSync(new URL("./recipes.json", import.meta.url), "utf8"));

const KNOWN_VOCAB_SLUGS = new Set([
  "prompt",
  "system-prompt",
  "prompt-engineering",
  "context-engineering",
  "context-window",
  "temperature",
  "hallucination",
  "grounding",
  "rag",
  "chain-of-thought",
  "reasoning-model",
  "few-shot-prompting",
  "evals",
  "guardrails",
  "vibe-coding",
  "diffusion-model",
  "multimodal",
  "hitl",
  "json",
  "prompt-injection",
  "agentic-workflow",
]);

test("recipes dataset covers all 7 categories with 10-15 well-sourced prompts each", () => {
  assert.equal(CATEGORIES.length, 7);
  const counts = Object.fromEntries(CATEGORY_IDS.map((id) => [id, 0]));
  const ids = new Set();

  for (const r of recipes) {
    assert.match(r.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, `invalid slug: ${r.id}`);
    assert.ok(!ids.has(r.id), `duplicate recipe id: ${r.id}`);
    ids.add(r.id);

    assert.ok(CATEGORY_IDS.includes(r.category), `unknown category for ${r.id}: ${r.category}`);
    counts[r.category] += 1;

    assert.ok(r.title?.trim(), `missing title on ${r.id}`);
    assert.ok(r.summary?.trim(), `missing summary on ${r.id}`);
    assert.ok(r.technique?.trim(), `missing technique on ${r.id}`);
    assert.ok(r.template?.trim(), `missing template on ${r.id}`);
    assert.ok(r.why?.trim(), `missing why note on ${r.id}`);
    assert.ok(r.source?.name?.trim(), `missing source name on ${r.id}`);
    assert.match(r.source?.url || "", /^https:\/\//, `invalid source URL on ${r.id}`);

    assert.ok(Array.isArray(r.slots) && r.slots.length >= 1, `${r.id} should have at least one fill-in slot`);
    const templateKeys = extractSlots(r.template);
    const declaredKeys = r.slots.map((s) => s.key);
    assert.deepEqual(
      new Set(declaredKeys),
      new Set(templateKeys),
      `slot mismatch on ${r.id}: declared=[${declaredKeys}] template=[${templateKeys}]`
    );
    for (const s of r.slots) {
      assert.ok(s.label?.trim(), `missing slot label on ${r.id}.${s.key}`);
      assert.ok(s.placeholder?.trim(), `missing slot placeholder on ${r.id}.${s.key}`);
    }

    assert.ok(Array.isArray(r.vocab) && r.vocab.length >= 1, `${r.id} should link to at least one vocab term`);
    for (const v of r.vocab) {
      assert.ok(v.label?.trim(), `missing vocab label on ${r.id}`);
      assert.ok(KNOWN_VOCAB_SLUGS.has(v.slug), `unknown vocab slug "${v.slug}" on ${r.id}`);
    }
  }

  for (const catId of CATEGORY_IDS) {
    assert.ok(
      counts[catId] >= 10 && counts[catId] <= 15,
      `category "${catId}" has ${counts[catId]} recipes (expected 10-15)`
    );
  }
});

test("renderPrompt interpolates filled slots and leaves unfilled placeholders intact", () => {
  const tpl = "Write about {topic} for {audience}. Repeat {topic} once.";
  assert.deepEqual(extractSlots(tpl), ["topic", "audience"]);
  assert.equal(
    renderPrompt(tpl, { topic: "  SQLite  " }),
    "Write about SQLite for {audience}. Repeat SQLite once."
  );
  assert.equal(
    renderPrompt(tpl, { topic: "SQLite", audience: "founders" }),
    "Write about SQLite for founders. Repeat SQLite once."
  );
  const sampleRecipe = { slots: [{ key: "topic" }, { key: "audience" }] };
  assert.deepEqual(getMissingSlots(sampleRecipe, { topic: "SQLite" }), ["audience"]);
  assert.deepEqual(getMissingSlots(sampleRecipe, { topic: "SQLite", audience: "founders" }), []);
});

test("buildLaunchTarget prefills ChatGPT and Claude and falls back to copy for Gemini or very long prompts", () => {
  const prompt = "Explain {topic} in 3 bullets.";
  const gpt = buildLaunchTarget("chatgpt", prompt);
  assert.equal(gpt.prefills, true);
  assert.equal(gpt.url, `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`);

  const claude = buildLaunchTarget("claude", prompt);
  assert.equal(claude.prefills, true);
  assert.equal(claude.url, `https://claude.ai/new?q=${encodeURIComponent(prompt)}`);

  const gemini = buildLaunchTarget("gemini", prompt);
  assert.equal(gemini.prefills, false);
  assert.equal(gemini.url, "https://gemini.google.com/app");
  assert.match(gemini.reason, /Gemini/i);

  const hugePrompt = "word ".repeat(1500);
  const longGpt = buildLaunchTarget("chatgpt", hugePrompt);
  assert.equal(longGpt.prefills, false);
  assert.equal(longGpt.url, "https://chatgpt.com/");
});

test("filterRecipes supports category, multi-word search, and favorites filtering", () => {
  const codingOnly = filterRecipes(recipes, { category: "coding" });
  assert.ok(codingOnly.length >= 10);
  assert.ok(codingOnly.every((r) => r.category === "coding"));

  const sqlSearch = filterRecipes(recipes, { query: "sql schema" });
  assert.ok(sqlSearch.some((r) => r.id === "sql-query-craftsman"));

  const favs = filterRecipes(recipes, {
    favoritesOnly: true,
    favoriteIds: new Set(["socratic-tutor", "root-cause-debugger"]),
  });
  assert.deepEqual(
    favs.map((r) => r.id).sort(),
    ["root-cause-debugger", "socratic-tutor"]
  );
});

test("vocabUrl builds deep links to /p/ai-tech-vocabulary/#<slug>", () => {
  assert.equal(vocabUrl("few-shot-prompting"), `${VOCAB_BASE}#few-shot-prompting`);
});

test("analyzePrompt checks Goal, Context, Format, and Examples without an AI call", () => {
  const empty = analyzePrompt("");
  assert.equal(empty.empty, true);
  assert.equal(empty.score, 0);
  assert.equal(empty.total, 4);

  const weak = analyzePrompt("Write an email about the delay");
  const weakById = Object.fromEntries(weak.checks.map((c) => [c.id, c.present]));
  assert.equal(weakById.goal, true);
  assert.equal(weakById.context, false);
  assert.equal(weakById.format, false);
  assert.equal(weakById.examples, false);
  assert.equal(weak.score, 1);

  const strong = analyzePrompt(
    "Goal: Summarize the Q3 incident for non-technical executives. " +
    "Context: Audience is leadership; avoid jargon. " +
    "Format: Return 3 bullet points under 120 words. " +
    'Example: "Checkout was down for 12 minutes due to a bad cache key."'
  );
  assert.equal(strong.score, 4);
  assert.ok(strong.checks.every((c) => c.present));

  const labeledExample = analyzePrompt("Classify these notes.\nExample: Approved");
  const labeledById = Object.fromEntries(labeledExample.checks.map((c) => [c.id, c.present]));
  assert.equal(labeledById.examples, true);

  const egExample = analyzePrompt("Keep tone crisp, e.g. short active verbs.");
  const egById = Object.fromEntries(egExample.checks.map((c) => [c.id, c.present]));
  assert.equal(egById.examples, true);

  const outputFormatOnly = analyzePrompt("Summarize the report for leadership.\nOutput: JSON");
  const outputFormatById = Object.fromEntries(outputFormatOnly.checks.map((c) => [c.id, c.present]));
  assert.equal(outputFormatById.format, true);
  assert.equal(outputFormatById.examples, false);

  const ioPair = analyzePrompt("Classify sentiment.\nInput: Great product\nOutput: Positive");
  const ioPairById = Object.fromEntries(ioPair.checks.map((c) => [c.id, c.present]));
  assert.equal(ioPairById.examples, true);
});
