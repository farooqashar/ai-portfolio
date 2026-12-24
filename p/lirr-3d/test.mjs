import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildSegments, parseAlerts, parseArrivals, parseTrains, predict, project, snap, status, trackLabel } from './data.mjs';

const network = JSON.parse(readFileSync(new URL('./network.json', import.meta.url), 'utf8'));
const segments = buildSegments(network.routes);

const feedTrain = (extra = {}) => ({
  train_id: 'a', train_num: '1662', railroad: 'LIRR',
  location: { latitude: 40.825485, longitude: -73.497605, speed: 55, heading: 78.8, source: 'GPS', timestamp: 1000 },
  status: { otp: -116, held: false, canceled: false },
  details: { branch: 'Port Jefferson', direction: 'E', headsign: 'Huntington', stops: [{ code: 'HUN', sched_time: 2000, posted: true, sign_track: '1' }] },
  ...extra,
});

test('bundled network covers the railroad', () => {
  assert.ok(network.stations.length > 120);
  assert.ok(network.land.length > 0);
  for (const code of ['NYK', 'GCT', 'JAM', 'HUN', 'MTK']) assert.ok(network.stations.some((s) => s.code === code), code);
  for (const s of network.stations) {
    assert.ok(snap(project(s.lon, s.lat), segments, '', 0.6), `${s.name} is off the track`);
  }
});

test('status reads negative otp as late', () => {
  assert.equal(status({ otp: -30 }).label, 'On time');
  assert.equal(status({ otp: 200 }).label, 'On time');
  assert.deepEqual(status({ otp: -150 }), { label: '3 min late', level: 'warn', late: 3 });
  assert.equal(status({ otp: -600 }).level, 'bad');
  assert.equal(status({ otp: -600, canceled: true }).label, 'Canceled');
  assert.equal(status({}).label, 'Scheduled');
});

test('track labels distinguish posted, expected and changed', () => {
  assert.equal(trackLabel({ track: '2', schedTrack: 'R2' }).kind, 'posted');
  assert.equal(trackLabel({ track: '3', schedTrack: '2' }).kind, 'changed');
  assert.equal(trackLabel({ schedTrack: '2' }).kind, 'expected');
  assert.equal(trackLabel({}).text, '');
});

test('parseTrains keeps LIRR trains with a position', () => {
  const trains = parseTrains([feedTrain(), feedTrain({ railroad: 'MNR' }), feedTrain({ location: {} })]);
  assert.equal(trains.length, 1);
  assert.equal(trains[0].delay, 116);
  assert.equal(trains[0].stops[0].track, '1');
  assert.equal(parseTrains([feedTrain({ details: undefined, consist: undefined, status: undefined })])[0].branch, '');
  assert.throws(() => parseTrains({ error: 'x' }));
});

test('predict follows the track and stops predicting old fixes', () => {
  const [train] = parseTrains([feedTrain()]);
  const start = predict(train, segments, 1000);
  const later = predict(train, segments, 1010);
  const moved = Math.hypot(later.x - start.x, later.z - start.z);
  assert.ok(moved > 0.15 && moved < 0.3, `moved ${moved} km in 10 s at 55 mph`);
  assert.ok(later.x > start.x, 'eastbound heading moves east');
  assert.ok(snap(later, segments, train.branch, 0.01));
  assert.deepEqual(predict(train, segments, 1020), predict(train, segments, 5000));
  const stopped = predict({ ...train, speed: 0 }, segments, 1015);
  assert.deepEqual(stopped, predict({ ...train, speed: 0 }, segments, 1000));
});

test('predict leaves an off-network position alone', () => {
  const [train] = parseTrains([feedTrain()]);
  const p = predict({ ...train, lat: 40.5, lon: -73, speed: 0 }, segments, 1000);
  assert.deepEqual({ x: p.x, z: p.z }, project(-73, 40.5));
});

test('parseArrivals sorts by expected time and drops departed trains', () => {
  const arrival = (num, time, otp) => ({ railroad: 'LIRR', train_num: num, time, stops: ['JAM', 'NYK'], status: { otp } });
  const rows = parseArrivals({ arrivals: [arrival('2', 1300, 0), arrival('1', 1000, -600), arrival('0', 500, 0)] }, 1000);
  assert.deepEqual(rows.map((r) => r.num), ['2', '1']);
  assert.equal(rows[0].destination, 'NYK');
  assert.throws(() => parseArrivals({}, 0));
  const gone = { ...arrival('3', 1000, 0), stop_status: 'DEPARTED' };
  const boarding = { ...arrival('4', 1000, 0), stop_status: 'BERTHED' };
  assert.deepEqual(parseArrivals({ arrivals: [gone, boarding] }, 1000).map((r) => r.num), ['4']);
  assert.deepEqual(parseArrivals({ arrivals: [arrival('5', 1100, 0)] }, 1000, 'NYK'), []);
  assert.equal(parseArrivals({ arrivals: [arrival('5', 1100, 0)] }, 1000, 'JAM').length, 1);
});

test('parseAlerts keeps only active alerts', () => {
  const alert = (text, start, end) => ({ alert: { active_period: [{ start, end }], header_text: { translation: [{ language: 'en', text }] } } });
  const out = parseAlerts({ entity: [alert('now', 1, 20), alert('later', 50, 60), alert('open', 5)] }, 10);
  assert.deepEqual(out.map((a) => a.header), ['now', 'open']);
  assert.deepEqual(parseAlerts({}, 10), []);
});
