import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { adjustPixels, defaults, frameGeometry, presets, downloadName, renderPhoto } from '../p/photography-studio/edit.mjs';
import { photos } from '../p/photography-studio/photos.mjs';

test('neutral adjustments preserve pixel values and alpha exactly', () => {
  const original = new Uint8ClampedArray([0, 20, 255, 120, 255, 130, 0, 255]);
  assert.deepEqual(adjustPixels(original.slice(), defaults()), original);
});

test('monochrome removes color, exposure brightens, warmth shifts red against blue', () => {
  const pixel = () => new Uint8ClampedArray([80, 120, 180, 255]);
  const mono = adjustPixels(pixel(), { ...defaults(), ...presets.Mono });
  assert.equal(mono[0], mono[1]);
  assert.equal(mono[1], mono[2]);
  const exposed = adjustPixels(pixel(), { ...defaults(), exposure: 25 });
  assert.ok(exposed[0] > 80 && exposed[1] > 120 && exposed[2] > 180);
  const warm = adjustPixels(pixel(), { ...defaults(), warmth: 30 });
  assert.ok(warm[0] > 80 && warm[2] < 180);
  assert.equal(warm[3], 255);
});

test('all presets produce bounded channels even for black and white extremes', () => {
  for (const preset of Object.values(presets)) {
    const result = adjustPixels(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]), { ...defaults(), ...preset });
    assert.ok([...result].every(channel => channel >= 0 && channel <= 255));
    assert.equal(result[3], 255);
    assert.equal(result[7], 255);
  }
});

test('original framing respects rotation, maximum edge, and never upscales', () => {
  assert.deepEqual(frameGeometry(4000, 3000, defaults()), { rw: 4000, rh: 3000, x: 0, y: 0, cropWidth: 4000, cropHeight: 3000, width: 2400, height: 1800 });
  const rotated = frameGeometry(4000, 3000, { ...defaults(), rotation: 90 });
  assert.equal(rotated.width, 1800);
  assert.equal(rotated.height, 2400);
  const small = frameGeometry(20, 10, defaults());
  assert.equal(small.width, 20);
  assert.equal(small.height, 10);
});

test('ratio crops remain centered and inside rotated bounds for every frame option', () => {
  for (const [width, height] of [[4000, 3000], [1200, 3000], [1, 1]]) {
    for (const rotation of [0, 90, 180, 270]) {
      for (const crop of ['1', '0.8', '1.7777777778']) {
        const frame = frameGeometry(width, height, { ...defaults(), rotation, crop });
        assert.ok(frame.x >= 0 && frame.y >= 0);
        assert.ok(frame.width >= 1 && frame.height >= 1);
        assert.ok(Math.max(frame.width, frame.height) <= 2400);
        assert.ok(Math.abs(frame.x * 2 + frame.cropWidth - frame.rw) < 1e-8);
        assert.ok(Math.abs(frame.y * 2 + frame.cropHeight - frame.rh) < 1e-8);
        assert.ok(Math.abs(frame.cropWidth / frame.cropHeight - Number(crop)) < 1e-8);
      }
    }
  }
});

test('preview and export draw through the same transforms and edit the same source', () => {
  const runs = [];
  function target() {
    const calls = [];
    const context = new Proxy({}, { get(_, key) {
      if (key === 'getImageData') return () => ({ data: new Uint8ClampedArray([80, 120, 180, 255]) });
      return (...args) => calls.push([key, ...args]);
    }, set() { return true; } });
    runs.push(calls);
    return { getContext: () => context };
  }
  const source = { naturalWidth: 4000, naturalHeight: 3000 };
  const state = { ...defaults(), ...presets.Film, crop: '1', rotation: 90, flip: true };
  const preview = target(), download = target();
  renderPhoto(source, state, preview, 1100);
  renderPhoto(source, state, download);
  assert.equal(preview.width, 1100);
  assert.equal(download.width, 2400);
  // Preview and export intentionally use different raster sizes. Source-space
  // transforms and pixel edits must match; output fills/scales follow that size.
  const sourceSpace = calls => calls.filter(([method]) => !['scale', 'fillRect'].includes(method));
  assert.deepEqual(sourceSpace(runs[0]), sourceSpace(runs[1]));
  assert.deepEqual(runs[0].find(([method]) => method === 'fillRect'), ['fillRect', 0, 0, 1100, 1100]);
  assert.deepEqual(runs[1].find(([method]) => method === 'fillRect'), ['fillRect', 0, 0, 2400, 2400]);
  assert.deepEqual(runs[0].findLast(([method]) => method === 'scale'), ['scale', -1, 1]);
  assert.equal(runs[0].find(([method]) => method === 'drawImage')[1], source);
});

test('every demo photo is unique, bundled locally and has a caption and alt text', () => {
  assert.equal(photos.length, 9);
  assert.equal(new Set(photos.map(photo => photo.id)).size, photos.length);
  for (const photo of photos) {
    assert.ok(photo.alt.length > 20 && photo.title && photo.location && photo.year);
    assert.ok(['Nature', 'Places', 'Details'].includes(photo.category));
    assert.ok(fs.existsSync(new URL(`../p/photography-studio/${photo.src}`, import.meta.url)));
    assert.equal(photo.uploaded, false);
  }
});

test('download filenames do not use user-supplied path characters or HTML', () => {
  assert.equal(downloadName('../../My Photo.PNG'), 'my-photo-elsewhere.jpg');
  assert.equal(downloadName('<img src=x onerror=alert(1)>.jpg'), 'img-src-x-onerror-alert-1-elsewhere.jpg');
  assert.equal(downloadName('📸.png'), 'my-photo-elsewhere.jpg');
});
