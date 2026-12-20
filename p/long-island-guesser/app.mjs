import { geography } from './data.mjs';
import { Game, project, unproject, ROUNDS } from './game.mjs';
import { readBests, recordBest } from './records.mjs';

const $ = id => document.getElementById(id);
const svg = $('map');
const group = $('geography');
const answerLayer = $('answer-layer');
const fmt = new Intl.NumberFormat('en-US');
let game, pin, view = { x: 0, y: 0, k: 1 };
let crosshair = [550, 280];
let drag = null;
let storage;
try { storage = window.localStorage; } catch { /* Private browsing may disable storage. */ }
let best = readBests(storage);

function element(name, attrs = {}, text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

function pathFor(rings) {
  return rings.map(r => r.map((p, i) => `${i ? 'L' : 'M'}${project(p).map(n => n.toFixed(2)).join(',')}`).join('') + 'Z').join('');
}
for (const county of geography.counties) $('land').append(element('path', { d: pathFor(county.rings), class: 'land' }));
const outlines = new Map();
for (const place of geography.outlines) {
  const node = element('path', { d: pathFor(place.rings), class: 'place-outline' });
  outlines.set(place.id, node);
  $('outlines').append(node);
}

function fit(points, maxZoom = 8, padding = 65) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const k = Math.min(maxZoom, (1100 - padding * 2) / Math.max(1, bounds[2] - bounds[0]), (560 - padding * 2) / Math.max(1, bounds[3] - bounds[1]));
  view = { k, x: 550 - (bounds[0] + bounds[2]) / 2 * k, y: 280 - (bounds[1] + bounds[3]) / 2 * k };
  applyView();
}
function fitArea() {
  fit(geography.counties.filter(c => game.mode === 'all' || c.name === game.mode).flatMap(c => c.rings.flatMap(r => r.map(project))));
}
function applyView() {
  group.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`);
  drawPins();
}
function zoom(factor) {
  const k = Math.max(.7, Math.min(12, view.k * factor));
  view.x = 550 - (550 - view.x) * k / view.k;
  view.y = 280 - (280 - view.y) * k / view.k;
  view.k = k;
  applyView();
}
function marker(point, color, label) {
  const [x, y] = project(point);
  const node = element('g', { transform: `translate(${x} ${y}) scale(${1 / view.k})` });
  node.append(element('circle', { r: 18, fill: color, opacity: '.12' }), element('circle', { r: 8, fill: color, stroke: '#fffefa', 'stroke-width': 3 }));
  node.append(element('title', {}, label));
  return node;
}
function drawPins() {
  answerLayer.replaceChildren();
  if (!game) return;
  const revealed = game.phase !== 'guess';
  if (revealed && pin) {
    const [x1, y1] = project(pin), [x2, y2] = project(game.current.point);
    answerLayer.append(element('line', { x1, y1, x2, y2, class: 'guess-line' }));
  }
  if (pin) answerLayer.append(marker(pin, '#cf6746', 'Your guess'));
  if (revealed) answerLayer.append(marker(game.current.point, '#184a43', `${game.current.name}: Census reference point`));
}
function distanceLabel(miles) { return miles < .1 ? 'Less than 0.1 mi' : `${miles.toFixed(1)} mi`; }
function stats() {
  $('total-score').innerHTML = `${fmt.format(game.total)} <small>/ 10,000</small>`;
  $('average').innerHTML = `${game.average === null ? '—' : game.average.toFixed(1)} <small>mi</small>`;
  const high = Number(best[game.mode]);
  $('best').textContent = Number.isInteger(high) && high >= 0 && high <= 10000 ? fmt.format(high) : '—';
}
function renderRound() {
  pin = null;
  for (const node of outlines.values()) node.classList.remove('answer');
  $('round-label').textContent = `ROUND ${String(game.index + 1).padStart(2, '0')} / ${ROUNDS}`;
  $('progress').replaceChildren(...Array.from({ length: ROUNDS }, (_, i) => {
    const item = document.createElement('i');
    item.className = i < game.index ? 'done' : i === game.index ? 'current' : '';
    return item;
  }));
  $('place-name').textContent = game.current.name;
  $('place-county').textContent = `${game.current.county} County`;
  $('prompt-help').textContent = 'Tap the map to make your guess.';
  $('pin-status').textContent = 'No pin placed yet';
  $('submit').innerHTML = 'Lock in guess <span aria-hidden="true">→</span>';
  $('submit').disabled = true;
  $('skip').hidden = false;
  $('result').hidden = true;
  $('map-instruction').textContent = 'TAP TO DROP A PIN';
  fitArea();
  stats();
}
function start(mode = 'all') {
  game = new Game(geography.towns, mode);
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
  $('summary').hidden = true;
  $('submit').hidden = false;
  renderRound();
}
function placePin(screen) {
  if (game.phase !== 'guess') return;
  pin = unproject([(screen[0] - view.x) / view.k, (screen[1] - view.y) / view.k]);
  $('pin-status').textContent = `${pin[1].toFixed(3)}° N · ${Math.abs(pin[0]).toFixed(3)}° W`;
  $('submit').disabled = false;
  $('prompt-help').textContent = 'Looking good? Lock it in, or move your pin.';
  drawPins();
}
function reveal(skipped = false) {
  const result = game.answer(skipped ? null : pin);
  if (!result) return;
  if (skipped) pin = null;
  outlines.get(game.current.id)?.classList.add('answer');
  const message = result.miles === null ? 'One to remember.' : result.miles < 1 ? 'Right on the doorstep.' : result.miles < 5 ? 'You know your island.' : result.miles < 15 ? 'In the neighborhood.' : 'A little detour.';
  $('result').replaceChildren();
  const headline = document.createElement('h3');
  headline.textContent = result.miles === null ? 'Place skipped' : `${distanceLabel(result.miles)} off`;
  const note = document.createElement('p'); note.textContent = message;
  const points = document.createElement('span'); points.className = 'earned'; points.textContent = `+ ${fmt.format(result.score)} / 1,000 POINTS`;
  $('result').append(headline, note, points);
  $('result').hidden = false;
  $('skip').hidden = true;
  $('prompt-help').textContent = 'Green is the actual place. Orange is your guess.';
  $('pin-status').textContent = skipped ? 'Skipped · 0 points' : 'Guess locked in';
  $('map-instruction').textContent = 'ACTUAL PLACE REVEALED';
  $('submit').disabled = false;
  $('submit').innerHTML = `${game.index === ROUNDS - 1 ? 'See my results' : 'Next place'} <span aria-hidden="true">→</span>`;
  const actual = project(game.current.point);
  fit(pin ? [project(pin), actual] : [actual], 3.7, 110);
  stats();
}
function finish() {
  best = recordBest(storage, best, game.mode, game.total);
  $('progress').querySelectorAll('i').forEach(i => i.className = 'done');
  $('round-label').textContent = '10 / 10 · COMPLETE';
  $('submit').hidden = true;
  $('pin-status').textContent = 'Thanks for taking the scenic route.';
  $('summary-copy').textContent = `${fmt.format(game.total)} / 10,000 points. ${game.average === null ? 'No pins placed' : `Your guesses averaged ${game.average.toFixed(1)} miles off`}. ${game.results.filter(r => r.miles === null).length} skipped. Ready for another trip?`;
  $('recap').replaceChildren(...game.results.map(r => {
    const row = document.createElement('tr');
    for (const value of [r.town.name, r.town.county, r.miles === null ? 'Skipped' : r.miles < .1 ? '< 0.1' : r.miles.toFixed(1), fmt.format(r.score)]) {
      const cell = document.createElement('td'); cell.textContent = value; row.append(cell);
    }
    return row;
  }));
  $('summary').hidden = false;
  stats();
  $('summary-title').setAttribute('tabindex', '-1');
  $('summary-title').focus({ preventScroll: true });
  $('summary').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
}
$('submit').addEventListener('click', () => {
  if (game.phase === 'guess' && pin) reveal();
  else if (game.phase === 'reveal') {
    game.next();
    if (game.phase === 'complete') finish();
    else { renderRound(); svg.focus({ preventScroll: true }); }
  }
});
$('skip').addEventListener('click', () => reveal(true));
document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => start(b.dataset.mode)));
$('restart').addEventListener('click', () => start(game.mode));
$('play-again').addEventListener('click', () => {
  start(game.mode); $('place-name').scrollIntoView({ block: 'center', behavior: 'instant' }); svg.focus({ preventScroll: true });
});
$('zoom-in').addEventListener('click', () => zoom(1.5));
$('zoom-out').addEventListener('click', () => zoom(1 / 1.5));
$('fit-map').addEventListener('click', fitArea);

function screenPoint(event) {
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  return [point.x, point.y];
}
svg.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  drag = { id: event.pointerId, screen: screenPoint(event), client: [event.clientX, event.clientY], view: { ...view }, moved: false };
  svg.setPointerCapture(event.pointerId);
});
svg.addEventListener('pointermove', event => {
  if (!drag || drag.id !== event.pointerId) return;
  const point = screenPoint(event);
  if (Math.hypot(event.clientX - drag.client[0], event.clientY - drag.client[1]) > 7) drag.moved = true;
  if (drag.moved) {
    view.x = drag.view.x + point[0] - drag.screen[0];
    view.y = drag.view.y + point[1] - drag.screen[1];
    applyView();
  }
});
svg.addEventListener('pointerup', event => {
  if (!drag || drag.id !== event.pointerId) return;
  if (!drag.moved) {
    // On tall phone viewports, visible SVG content can extend past the viewBox
    // into its letterboxing. Accept the whole rendered viewport, not just its
    // nominal coordinate rectangle; pointer capture still requires a bounds check.
    const rect = svg.getBoundingClientRect();
    if (event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom) placePin(screenPoint(event));
  }
  drag = null;
});
svg.addEventListener('pointercancel', () => drag = null);
svg.addEventListener('lostpointercapture', () => drag = null);
svg.addEventListener('keydown', event => {
  const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (moves[event.key]) {
    event.preventDefault();
    const step = event.shiftKey ? 3 : 15;
    crosshair = crosshair.map((n, i) => Math.max(5, Math.min(i ? 555 : 1095, n + moves[event.key][i] * step)));
    $('crosshair').setAttribute('transform', `translate(${crosshair.join(' ')})`);
  } else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); placePin(crosshair); }
  else if (event.key === '+' || event.key === '=') { event.preventDefault(); zoom(1.5); }
  else if (event.key === '-') { event.preventDefault(); zoom(1 / 1.5); }
});
$('place-name').setAttribute('aria-live', 'polite');
start();
