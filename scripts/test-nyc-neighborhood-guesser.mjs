import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const dir = new URL('../p/nyc-neighborhood-guesser/', import.meta.url);
const context = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync(new URL('geometry.js', dir), 'utf8'), context);
vm.runInContext(fs.readFileSync(new URL('data.js', dir), 'utf8'), context);
const { project, unproject, contains, nearestPoint, score, shuffle, bounds } = context.NYCGeometry;
const areas = context.window.NYC_AREAS;

const point = [-73.985, 40.748];
assert.ok(unproject(project(point)).every((n, i) => Math.abs(n - point[i]) < 1e-10));
// Square with a hole, plus a separate island. All rings must participate.
const square = [[-74, 40.7], [-73.99, 40.7], [-73.99, 40.71], [-74, 40.71], [-74, 40.7]];
const hole = [[-73.996, 40.704], [-73.994, 40.704], [-73.994, 40.706], [-73.996, 40.706], [-73.996, 40.704]];
const island = square.map(([x, y]) => [x + .02, y]);
const polygons = [[square, hole], [island]];
assert.equal(contains([-73.999, 40.701], polygons), true);
assert.equal(contains([-73.995, 40.705], polygons), false);
assert.equal(contains([-73.975, 40.705], polygons), true);
assert.equal(nearestPoint([-73.999, 40.701], polygons).miles, 0);
assert.equal(nearestPoint([-73.975, 40.705], polygons).miles, 0);
assert.ok(Math.abs(nearestPoint([-74, 40.69], polygons).miles - .690934) < .00001);
assert.ok(nearestPoint([-73.995, 40.705], polygons).miles > 0);
assert.equal(nearestPoint([-74, 40.7], polygons).miles, 0);
assert.equal(score(0), 1000);
assert.equal(score(1), 607);
assert.equal(score(2), 368);
for (let miles = .1; miles < 50; miles += .1) assert.ok(score(miles) <= score(miles - .1));

assert.equal(areas.length, 262);
assert.equal(areas.filter(a => a.residential).length, 197);
assert.equal(new Set(areas.map(a => a.id)).size, areas.length);
for (const borough of ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island']) {
  const pool = areas.filter(a => a.residential && a.borough === borough);
  assert.ok(pool.length >= 10, `${borough} has enough areas for a full game`);
  const round = shuffle(pool).slice(0, 10);
  assert.equal(new Set(round.map(a => a.id)).size, 10);
  assert.equal(pool.length, areas.filter(a => a.residential && a.borough === borough).length);
}
for (const area of areas) {
  assert.ok(area.name && area.borough);
  assert.ok(bounds([area]).every(Number.isFinite));
  for (const rings of area.polygons) for (const ring of rings) {
    assert.ok(ring.length >= 4);
    assert.deepEqual([...ring[0]], [...ring.at(-1)]);
    for (const [lon, lat] of ring) assert.ok(lon > -74.3 && lon < -73.6 && lat > 40.4 && lat < 41);
  }
}
const greenpoint = areas.find(a => a.name === 'Greenpoint');
assert.ok(contains([-73.951, 40.730], greenpoint.polygons), 'Real NYC coordinate is inside Greenpoint');
assert.ok(nearestPoint([-74.01, 40.72], greenpoint.polygons).miles > 1, 'Manhattan pin misses Greenpoint');
console.log('NYC game: projection, polygon holes/islands, mile distances, scoring, unique rounds and all 262 outlines OK.');
