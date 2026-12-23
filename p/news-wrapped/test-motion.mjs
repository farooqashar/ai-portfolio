import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./motion.mjs', import.meta.url), 'utf8');

// Exercise progressive enhancement with only the browser APIs each case provides.
function browser({ legacyMedia = false, intersections = false } = {}) {
  const root = { dataset: {}, style: { setProperty() {} }, scrollHeight: 100, clientHeight: 100 };
  const button = { addEventListener(type, listener) { this[type] = listener; }, setAttribute() {} };
  let change;
  const preference = {
    matches: false,
    [legacyMedia ? 'addListener' : 'addEventListener'](...args) { change = args.at(-1); }
  };
  const content = { textContent: '', style: { setProperty() {} }, setAttribute() {} };
  const elements = { '#motion-toggle': button, '#recap-number': content, '#recap-dialog': content, '#recap-content': content, '#stat-stories': content, '.stats-strip': content };
  const observers = [], frames = [];
  class Observer {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  const motion = runInNewContext(source.replace('export function', 'function') + '\ncreateMotion();', {
    document: { documentElement: root, querySelector: selector => elements[selector], querySelectorAll: selector => selector.startsWith('.hero-copy') ? [content] : [] },
    matchMedia: () => preference, addEventListener() {}, scrollY: 0,
    IntersectionObserver: intersections ? Observer : undefined, performance: { now: () => 1000 },
    requestAnimationFrame: callback => { frames.push(callback); return frames.length; }, cancelAnimationFrame() {}
  });
  return { root, button, preference, content, motion, observers, frames, change: () => change() };
}

test('legacy media-query listeners still initialize and respond to reduced motion', () => {
  const page = browser({ legacyMedia: true });
  assert.equal(page.root.dataset.motion, 'running');
  page.preference.matches = true;
  page.change();
  assert.equal(page.root.dataset.motion, 'paused');
  assert.equal(page.button.disabled, true);
  assert.match(page.button.innerHTML, /Motion reduced/);
});

test('animations without a finished promise play and can be stopped', () => {
  const page = browser();
  let finishes = 0;
  const events = {};
  page.content.animate = () => ({
    addEventListener(type, listener) { events[type] = listener; },
    finish() { finishes++; events.finish(); }
  });
  page.motion.intro();
  assert.equal(typeof events.finish, 'function');
  page.button.click();
  assert.equal(finishes, 1);
  assert.equal(page.root.dataset.motion, 'paused');
  page.button.click();
  page.button.click();
  assert.equal(finishes, 1, 'completed animations are removed from the active set');
});

test('recap chapters work without getAnimations, including while reduced motion is enabled', () => {
  const page = browser();
  let plays = 0;
  page.content.animate = () => { plays++; return { addEventListener() {}, finish() {} }; };
  page.motion.chapter(2);
  assert.equal(page.content.textContent, '03');
  assert.equal(plays, 1);
  page.preference.matches = true;
  page.change();
  page.motion.chapter(3);
  assert.equal(page.content.textContent, '04');
  assert.equal(plays, 1, 'reduced-motion chapters do not animate');
});

test('counter stays bounded when the first frame timestamp predates the observer callback', () => {
  const page = browser({ intersections: true });
  page.motion.countStats({ '#stat-stories': 7401 });
  page.observers.at(-1).callback([{ isIntersecting: true }]);
  page.frames.shift()(990);
  assert.equal(page.content.textContent, '0');
  page.frames.shift()(1575);
  const halfway = Number(page.content.textContent.replaceAll(',', ''));
  assert.ok(halfway > 0 && halfway < 7401);
  page.frames.shift()(2300);
  assert.equal(page.content.textContent, '7,401');
});
