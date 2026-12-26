import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { categories, tools } from './data.js';
import { filters, findTools } from './search.js';

const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8').replace(/^import .*;\n/gm, '');

function loadDirectory(hash) {
  const elements = new Map();
  const scrolled = [];
  const focused = [];
  const element = () => ({
    value: '',
    dataset: {},
    children: [],
    classList: { add() {} },
    set id(id) { this.elementId = id; elements.set(id, this); },
    setAttribute(name, value) { this[name] = value; },
    hasAttribute(name) { return Object.hasOwn(this, name); },
    removeAttribute(name) { delete this[name]; },
    addEventListener(name, listener) { this[name] = listener; },
    append(...children) { this.children.push(...children); },
    prepend(...children) { this.children.unshift(...children); },
    replaceChildren(...children) { this.children = children; },
    matches(selector) { return selector === '.' + this.className; },
    scrollIntoView() { scrolled.push(this.elementId); },
    focus({ preventScroll }) { focused.push([this.elementId, preventScroll]); },
  });
  for (const id of ['query', 'reset', 'results', 'result-count', 'category-links', 'category-toggle', 'theme', 'filters', 'total']) {
    elements.set(id, element());
  }
  vm.runInNewContext(app, {
    categories, tools, filters, findTools,
    document: {
      getElementById: (id) => elements.get(id) ?? null,
      createElement: element,
      createElementNS: element,
      createDocumentFragment: element,
      documentElement: element(),
      addEventListener() {},
    },
    window: { addEventListener() {} },
    location: { hash },
  });
  return { elements, scrolled, focused };
}

test('directory starts without a hash and only scrolls to a valid category hash', () => {
  for (const [hash, expected] of [['', []], ['#chat', ['chat']], ['#unknown', []], ['#results', []]]) {
    const { elements, scrolled } = loadDirectory(hash);
    assert.equal(elements.get('result-count').textContent, 'Showing all ' + tools.length + ' tools');
    assert.deepEqual(scrolled, expected, hash);
  }
});

test('clicking the current category explicitly scrolls back to it without changing the hash', () => {
  const { elements, scrolled, focused } = loadDirectory('#chat');
  const links = elements.get('category-links').children;
  const click = (href, modifiers = {}) => {
    const event = { ...modifiers, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    links.find((link) => link.href === href).click(event);
    return event.defaultPrevented;
  };

  assert.ok(click('#chat'));
  assert.deepEqual(scrolled, ['chat', 'chat']);
  assert.deepEqual(focused, [['chat', true]]);
  assert.equal(elements.get('category-toggle')['aria-expanded'], 'false');

  assert.equal(click('#coding'), false);
  assert.equal(click('#chat', { ctrlKey: true }), false);
  assert.deepEqual(scrolled, ['chat', 'chat']);
  assert.deepEqual(focused, [['chat', true], ['coding', true]]);
});

test('snapshot has unique tools with usable links and all required data', () => {
  assert.ok(tools.length >= 145);
  const names = new Set();
  const urls = new Set();
  for (const tool of tools) {
    for (const field of ['name', 'url', 'description', 'free', 'category']) {
      assert.equal(typeof tool[field], 'string', field);
      assert.ok(tool[field].trim(), field);
    }
    for (const { key } of filters) assert.equal(typeof tool[key], 'boolean', key);
    assert.ok(categories.some(({ id }) => id === tool.category), tool.name);
    const url = new URL(tool.url);
    assert.equal(url.protocol, 'https:');
    assert.ok(url.hostname.includes('.'));
    assert.equal(url.username + url.password, '');
    const name = tool.name.toLowerCase().trim();
    const link = url.href.replace(/\/$/, '');
    assert.ok(!names.has(name), tool.name);
    assert.ok(!urls.has(link), tool.url);
    names.add(name);
    urls.add(link);
  }
});

test('each category is populated and has one to three top picks', () => {
  assert.equal(categories.length, 10);
  assert.equal(new Set(categories.map(({ id }) => id)).size, categories.length);
  for (const { id } of categories) {
    const category = tools.filter((tool) => tool.category === id);
    assert.ok(category.length, id);
    const stars = category.filter((tool) => tool.starred).length;
    assert.ok(stars >= 1 && stars <= 3, id);
  }
});

test('Free forever includes recurring allowances, not one-time credits', () => {
  const matches = new Set(findTools(tools, '', ['freeForever']).map(({ name }) => name));
  for (const name of ['Suno', 'ElevenLabs', 'Poe', 'Duck.ai', 'Auphonic', 'Cloudflare Workers AI']) {
    assert.ok(matches.has(name), name);
  }
  for (const name of ['Runway', 'Hailuo AI', 'Gamma']) {
    assert.ok(!matches.has(name), name);
  }
});

test('No signup includes tools with guest access, not account-only free plans', () => {
  const matches = new Set(findTools(tools, '', ['noSignup']).map(({ name }) => name));
  for (const name of ['Microsoft Copilot', 'BandLab SongStarter', 'Perplexity', 'ChatPDF']) {
    assert.ok(matches.has(name), name);
  }
  for (const name of ['Amazon Q Developer', 'Microsoft Designer Image Creator']) {
    assert.ok(!matches.has(name), name);
  }
});

test('search matches names, descriptions, free notes, categories and tags', () => {
  const has = (query, name) => findTools(tools, query, []).some((tool) => tool.name === name);
  assert.ok(has('WHISPER.CPP', 'whisper.cpp'));
  assert.ok(has('lightweight native', 'whisper.cpp'));
  assert.ok(has('daily usage limits', 'Duck.ai'));
  assert.ok(has('Research Search Docs', 'Perplexity'));
  assert.equal(has('Leonardo.Ai typography', 'Leonardo.Ai'), false);
  assert.ok(has('runs on your laptop', 'Ollama'));
  assert.ok(has('open source comfyuI node', 'ComfyUI'));
});

test('search matches across apostrophes, quotation marks and hyphens', () => {
  const has = (query, name) => findTools(tools, query, []).some((tool) => tool.name === name);
  assert.ok(has("Google's assistant", 'Google Gemini'));
  assert.ok(has('Kokoro open-source', 'Kokoro'));
  assert.ok(has('“Kokoro” open‑source', 'Kokoro'));
  assert.deepEqual(findTools(tools, '“—”', []), tools);
});

test('search keeps C++ and C# distinct from each other and unrelated tools', () => {
  const cpp = { name: 'C++ helper', category: 'coding' };
  const csharp = { name: 'C# helper', category: 'coding' };
  const unrelated = { name: 'Writing assistant', category: 'writing' };
  const entries = [cpp, csharp, unrelated];
  assert.deepEqual(findTools(entries, 'C++', []), [cpp]);
  assert.deepEqual(findTools(entries, 'C#', []), [csharp]);
});

test('query and filters narrow results together', () => {
  assert.deepEqual(
    findTools(tools, 'Ollama', ['local', 'openSource', 'starred']).map(({ name }) => name),
    ['Ollama'],
  );
  assert.deepEqual(findTools(tools, 'ChatGPT', ['local', 'openSource']), []);
});

test('blank query returns every tool; an unmatched query returns none', () => {
  assert.deepEqual(findTools(tools, '   ', []), tools);
  assert.deepEqual(findTools([], 'whisper', []), []);
  assert.deepEqual(findTools(tools, 'xyzzy not a tool', []), []);
});
