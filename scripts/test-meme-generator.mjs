import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import { scenes, colors, memes, pickAnother, wrapText, fitCaption, textDirection } from "../p/meme-generator/memes.mjs";

test("every preset has a local scene and captions within the editor limit", () => {
  assert.equal(new Set(memes.map((meme) => meme.id)).size, memes.length);
  for (const meme of memes) {
    assert.ok(scenes.some((scene) => scene.id === meme.scene));
    for (const caption of [meme.top, meme.bottom]) assert.ok(caption.length > 0 && caption.length <= 140);
  }
  for (const scene of scenes) {
    assert.ok(fs.existsSync(new URL(`../p/meme-generator/${scene.id}.svg`, import.meta.url)));
  }
  for (const color of colors) assert.match(color.value, /^#[a-f0-9]{6}$/i);
});

test("surprise never repeats the selected preset, including with a category filter", () => {
  for (const category of new Set(memes.map((meme) => meme.category))) {
    const pool = memes.filter((meme) => meme.category === category);
    for (const current of pool) {
      for (const random of [0, 0.25, 0.5, 0.999999]) {
        const next = pickAnother(pool, current.id, () => random);
        assert.notEqual(next.id, current.id);
        assert.equal(next.category, category);
      }
    }
  }
  assert.equal(pickAnother([memes[0]], memes[0].id), memes[0]);
});

test("caption wrapping keeps words together when possible and normalizes whitespace", () => {
  assert.deepEqual(wrapText("  Hello   tiny\nworld  ", (text) => text.length, 11), ["Hello tiny", "world"]);
  assert.deepEqual(wrapText("   \n ", (text) => text.length, 11), []);
});

test("long unbroken captions wrap without dropping text or splitting Unicode pairs", () => {
  const caption = "🚀".repeat(70);
  const lines = wrapText(caption, (text) => [...text].length, 9);
  assert.equal(lines.join(""), caption);
  assert.ok(lines.every((line) => [...line].length <= 9));
  assert.ok(lines.every((line) => !/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u.test(line)));
});

// A deliberately wide glyph estimate stresses the available export bounds.
const context = {
  font: "",
  measureText(text) { return { width: [...text].length * Number(this.font.match(/(\d+)px/)[1]) }; },
};

test("all presets and maximum-length edits fit the PNG caption boxes without truncation", () => {
  const captions = [...memes.flatMap((meme) => [meme.top, meme.bottom]), "W".repeat(140), "A ".repeat(70), "🚀".repeat(70)];
  for (const caption of captions) {
    for (const text of [caption, caption.toUpperCase()]) {
      const layout = fitCaption(context, text, 840, 146);
      assert.ok(layout.lines.length > 0);
      assert.ok(layout.lines.length * layout.lineHeight <= 146);
      assert.ok(layout.lines.every((line) => context.measureText(line).width <= 840));
      assert.equal(layout.lines.join("").replace(/\s/gu, ""), text.replace(/\s/gu, ""));
    }
  }
});

test("an intentionally blank caption stays blank", () => {
  assert.deepEqual(fitCaption(context, "", 840, 146).lines, []);
});

test("caption direction follows the first letter, not punctuation, digits, or emoji", () => {
  for (const caption of ["مرحبا!", "שלום!", "🚀 123 مرحبا!", "... שלום world!"]) assert.equal(textDirection(caption), "rtl");
  for (const caption of ["Hello!", "123 hello שלום", "🚀", "", "こんにちは!"]) assert.equal(textDirection(caption), "ltr");
});
