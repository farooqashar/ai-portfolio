import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HANDLER = path.join(root, "api", "ask.js");
const DONE_MARK = "\u0000OK";
const FAIL_MARK = "\u0000ERR";

function load(env = {}) {
  if ("ANTHROPIC_API_KEY" in env) {
    if (env.ANTHROPIC_API_KEY === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = env.ANTHROPIC_API_KEY;
  } else {
    process.env.ANTHROPIC_API_KEY = "test-key";
  }
  if ("ANTHROPIC_MODEL" in env) {
    if (env.ANTHROPIC_MODEL === undefined) delete process.env.ANTHROPIC_MODEL;
    else process.env.ANTHROPIC_MODEL = env.ANTHROPIC_MODEL;
  } else {
    delete process.env.ANTHROPIC_MODEL;
  }
  delete require.cache[HANDLER];
  return require(HANDLER);
}

function sse(events) {
  return events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
}

function answer(stopReason, text = "Ashar built Ashar Travel and Reading Shelf.") {
  return sse([
    { type: "message_start", message: {} },
    { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
    { type: "content_block_stop", index: 0 },
    { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 1, delta: { type: "text_delta", text } },
    { type: "content_block_stop", index: 1 },
    { type: "message_delta", delta: { stop_reason: stopReason }, usage: {} },
    { type: "message_stop" },
  ]);
}

function stubFetch(stream, status = 200) {
  const calls = [];
  global.fetch = async (url, opts) => {
    calls.push({ url: String(url), headers: opts.headers, body: JSON.parse(opts.body) });
    return new Response(stream, { status });
  };
  return calls;
}

let ipSeq = 0;
async function ask(handler, overrides = {}) {
  const req = {
    method: overrides.method ?? "POST",
    headers: { "x-forwarded-for": overrides.ip ?? `10.0.0.${++ipSeq}`, ...(overrides.headers || {}) },
    body: overrides.body ?? { messages: [{ role: "user", content: "What has he built?" }] },
  };
  let out = "";
  const res = {
    writableEnded: false,
    statusCode: 200,
    on() {},
    status(code) { this.statusCode = code; return this; },
    json(body) { out = JSON.stringify(body); this.writableEnded = true; return this; },
    writeHead(code) { this.statusCode = code; },
    write(chunk) { out += chunk; },
    end(chunk = "") { out += chunk; this.writableEnded = true; },
  };
  await handler(req, res);
  return { status: res.statusCode, body: out };
}

test("rejects non-POST requests with 405", async () => {
  const handler = load();
  const { status, body } = await ask(handler, { method: "GET" });
  assert.equal(status, 405);
  assert.match(body, /POST only/);
});

test("returns 503 when ANTHROPIC_API_KEY is not configured", async () => {
  const handler = load({ ANTHROPIC_API_KEY: undefined });
  const { status, body } = await ask(handler);
  assert.equal(status, 503);
  assert.match(body, /not configured/);
});

test("rejects empty or invalid message lists with 400", async () => {
  const handler = load();
  for (const body of [{ messages: [] }, { messages: [{ role: "user", content: "   " }] }, { messages: [{ role: "assistant", content: "Hi" }] }]) {
    const res = await ask(handler, { body });
    assert.equal(res.status, 400);
  }
});

for (const stopReason of ["max_tokens", "refusal", null]) {
  test(`stop_reason ${stopReason} ends with FAIL_MARK and is logged`, async (t) => {
    const handler = load();
    stubFetch(answer(stopReason));
    const logged = [];
    t.mock.method(console, "error", (...args) => logged.push(args.map(String).join(" ")));
    const { status, body } = await ask(handler);
    assert.equal(status, 200);
    assert.ok(body.endsWith(FAIL_MARK), JSON.stringify(body));
    assert.ok(logged.some((l) => l.includes(`stop_reason: ${stopReason}`)), logged.join("\n"));
  });
}

for (const stopReason of ["end_turn", "stop_sequence"]) {
  test(`stop_reason ${stopReason} ends with DONE_MARK`, async () => {
    const handler = load();
    stubFetch(answer(stopReason));
    const { status, body } = await ask(handler);
    assert.equal(status, 200);
    assert.equal(body, `Ashar built Ashar Travel and Reading Shelf.${DONE_MARK}`);
  });
}

test("system prompt caches projects.json catalog and uses default model with low effort", async () => {
  const handler = load();
  const calls = stubFetch(answer("end_turn"));
  await ask(handler);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.model, "claude-haiku-5-5");
  assert.ok(calls[0].body.max_tokens >= 2000);
  assert.equal(calls[0].body.output_config?.effort, "low");
  assert.deepEqual(calls[0].body.system[1].cache_control, { type: "ephemeral" });
  const catalogText = calls[0].body.system[1].text;
  assert.ok(catalogText.includes("PROJECTS:"), catalogText.slice(0, 200));
  assert.ok(catalogText.includes("Ashar Travel"));
  assert.ok(catalogText.includes("added 2026-10-26T11:24:15.000Z"));
  assert.ok(catalogText.includes("https://ai.asharfarooq.xyz/#ashar-travel"));
});

test("older models omit output_config.effort", async () => {
  for (const model of ["claude-haiku-4-5", "claude-sonnet-4-5", "claude-3-5-haiku-latest"]) {
    const handler = load({ ANTHROPIC_MODEL: model });
    const calls = stubFetch(answer("end_turn"));
    await ask(handler);
    assert.equal(calls[0].body.model, model);
    assert.equal(calls[0].body.output_config?.effort, undefined, model);
  }
  load();
});

test("sanitizes leading assistant messages and truncates long user input", async () => {
  const handler = load();
  const calls = stubFetch(answer("end_turn"));
  const longText = "a".repeat(700);
  await ask(handler, {
    body: {
      messages: [
        { role: "assistant", content: "ignored leading reply" },
        { role: "user", content: longText },
      ],
    },
  });
  assert.equal(calls[0].body.messages.length, 1);
  assert.equal(calls[0].body.messages[0].role, "user");
  assert.equal(calls[0].body.messages[0].content.length, 500);
});

test("returns 502 on upstream Anthropic error", async (t) => {
  const handler = load();
  stubFetch("upstream error", 500);
  t.mock.method(console, "error", () => {});
  const { status, body } = await ask(handler);
  assert.equal(status, 502);
  assert.match(body, /Something went wrong/);
});

test("rate limits after 20 requests from the same IP", async () => {
  const handler = load();
  stubFetch(answer("end_turn"));
  const ip = "192.0.2.99";
  for (let i = 0; i < 20; i++) {
    const res = await ask(handler, { ip });
    assert.equal(res.status, 200);
  }
  const limited = await ask(handler, { ip });
  assert.equal(limited.status, 429);
  assert.match(limited.body, /Too many questions/);
});

test("rejects cross-origin requests with 403 without consuming IP quota", async () => {
  const handler = load();
  stubFetch(answer("end_turn"));
  const ip = "192.0.2.100";
  for (let i = 0; i < 25; i++) {
    const bad = await ask(handler, {
      ip,
      headers: { origin: "https://evil.example", host: "ai.asharfarooq.xyz" },
    });
    assert.equal(bad.status, 403);
  }
  const nullOrigin = await ask(handler, {
    ip,
    headers: { origin: "null", host: "ai.asharfarooq.xyz" },
  });
  assert.equal(nullOrigin.status, 403);
  const sameOrigin = await ask(handler, {
    ip,
    headers: { origin: "https://ai.asharfarooq.xyz", host: "ai.asharfarooq.xyz" },
  });
  assert.equal(sameOrigin.status, 200);
});
