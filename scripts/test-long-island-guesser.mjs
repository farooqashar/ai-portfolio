import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Game, distanceMiles, scoreFor, project, unproject } from '../p/long-island-guesser/game.mjs';
import { geography } from '../p/long-island-guesser/data.mjs';
import { readBests, recordBest } from '../p/long-island-guesser/records.mjs';

test('distance uses miles, is symmetric, and matches NYC–Montauk distance', () => {
  const nyc = [-74.006, 40.7128], montauk = [-71.9545, 41.0359];
  assert.equal(distanceMiles(nyc, nyc), 0);
  assert.ok(Math.abs(distanceMiles(nyc, montauk) - 109.4) < .5);
  assert.equal(distanceMiles(nyc, montauk), distanceMiles(montauk, nyc));
  assert.equal(scoreFor(0), 1000);
  assert.ok(scoreFor(1) > scoreFor(10));
  assert.ok(scoreFor(100) >= 0);
});

test('all 80 official place points round-trip through map coordinates', () => {
  assert.equal(geography.towns.length, 80);
  assert.equal(new Set(geography.towns.map(t => t.id)).size, 80);
  assert.equal(geography.towns.filter(t => t.county === 'Nassau').length, 30);
  assert.equal(geography.towns.filter(t => t.county === 'Suffolk').length, 50);
  for (const town of geography.towns) {
    assert.ok(geography.outlines.some(p => p.id === town.id));
    const back = unproject(project(town.point));
    assert.ok(distanceMiles(back, town.point) < .00001);
    assert.ok(town.point[0] >= -73.77 && town.point[0] <= -71.85);
    assert.ok(town.point[1] >= 40.57 && town.point[1] <= 41.3);
  }
});

test('county games have ten unique matching prompts, with no mutation of source data', () => {
  for (const mode of ['all', 'Nassau', 'Suffolk']) {
    const game = new Game(geography.towns, mode);
    assert.equal(game.deck.length, 10);
    assert.equal(new Set(game.deck.map(t => t.id)).size, 10);
    if (mode !== 'all') assert.ok(game.deck.every(t => t.county === mode));
  }
  assert.equal(geography.towns.length, 80);
});

test('a game cannot double-score or advance unanswered; ten exact guesses finish at 10,000', () => {
  const game = new Game(geography.towns);
  game.next();
  assert.equal(game.index, 0);
  for (let i = 0; i < 10; i++) {
    assert.equal(game.index, i);
    assert.equal(game.answer(game.current.point).score, 1000);
    assert.equal(game.answer(game.current.point), null);
    game.next();
  }
  assert.equal(game.phase, 'complete');
  assert.equal(game.results.length, 10);
  assert.equal(game.total, 10000);
  assert.equal(game.average, 0);
  assert.equal(game.answer([0, 0]), null);
});

test('skips score zero and do not distort the average distance of placed pins', () => {
  const game = new Game(geography.towns);
  assert.equal(game.average, null);
  assert.equal(game.answer().miles, null);
  assert.equal(game.total, 0);
  game.next();
  const distance = game.answer([-73.5, 40.8]).miles;
  assert.equal(game.average, distance);
  game.next();
  while (game.phase !== 'complete') { game.answer(); game.next(); }
  assert.equal(game.results.length, 10);
  assert.equal(game.guessed.length, 1);
});

test('stale tabs preserve newer records in other areas and never lower a best', () => {
  let value = null;
  const storage = { getItem: () => value, setItem: (_, next) => value = next };
  const firstTab = readBests(storage), secondTab = readBests(storage);
  recordBest(storage, firstTab, 'Nassau', 8500);
  recordBest(storage, secondTab, 'Suffolk', 9000);
  recordBest(storage, firstTab, 'Suffolk', 1000);
  assert.deepEqual(readBests(storage), { Nassau: 8500, Suffolk: 9000 });
});

test('blocked or corrupt storage never prevents recording an in-memory best', () => {
  assert.deepEqual(readBests(undefined), {});
  assert.deepEqual(recordBest(undefined, { all: 500 }, 'all', 100), { all: 500 });
  for (const value of ['broken JSON', 'null', '[]', '{"Nassau":-10,"Suffolk":99999,"all":"1000"}']) {
    assert.deepEqual(readBests({ getItem: () => value }), {});
  }
});
