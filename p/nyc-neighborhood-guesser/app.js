(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  if (!window.NYC_AREAS || !window.NYCGeometry) {
    $('target').textContent = 'The map didn’t load.';
    $('instruction').textContent = 'Please reload the page to try again.';
    return;
  }
  const { project, unproject, contains, nearestPoint, bounds, shuffle, score } = NYCGeometry;
  const areas = window.NYC_AREAS;
  const playable = areas.filter(area => area.residential);
  const svg = $('map');
  const NS = 'http://www.w3.org/2000/svg';
  const ROUNDS = 10;
  let deck, round, history, guess, answer, phase, filter = 'all';
  let view, homeView, cursor, keyboardCursor = false, gesture = null;

  function element(name, attrs, parent) {
    const node = document.createElementNS(NS, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (parent) parent.appendChild(node);
    return node;
  }
  function pathFor(area) {
    return area.polygons.map(rings => rings.map(ring => ring.map((point, i) => {
      const [x, y] = project(point);
      return `${i ? 'L' : 'M'}${x.toFixed(3)},${y.toFixed(3)}`;
    }).join('') + 'Z').join('')).join('');
  }

  const paths = new Map();
  for (const area of areas) {
    const node = element('path', { d: pathFor(area), 'fill-rule': 'evenodd', class: `area${area.residential ? '' : ' nonresidential'}`, 'aria-hidden': 'true' }, $('areas'));
    paths.set(area.id, node);
  }

  function bestScore() {
    try {
      const value = Number(localStorage.getItem(`nyc-neighborhood-best-v1-${filter}`));
      return Number.isFinite(value) && value > 0 && value <= ROUNDS * 1000 ? value : 0;
    } catch { return 0; }
  }

  function totalScore() { return history.reduce((total, item) => total + item.points, 0); }
  function updateStats() {
    $('total').replaceChildren(document.createTextNode(totalScore().toLocaleString()));
    const max = document.createElement('span');
    max.textContent = ' / 10,000'; $('total').appendChild(max);
    const best = bestScore();
    $('best').textContent = best ? best.toLocaleString() : '—';
  }

  function fit(areaList, extraPoint) {
    const [left, top, right, bottom] = bounds(areaList);
    let x1 = left, x2 = right, y1 = top, y2 = bottom;
    if (extraPoint) {
      const [x, y] = project(extraPoint);
      x1 = Math.min(x1, x); x2 = Math.max(x2, x);
      y1 = Math.min(y1, y); y2 = Math.max(y2, y);
    }
    const rect = svg.getBoundingClientRect();
    const aspect = rect.width / (rect.height || 1);
    let width = Math.max(x2 - x1, 2.4) * 1.18;
    let height = Math.max(y2 - y1, 2.4) * 1.18;
    if (width / height < aspect) width = height * aspect;
    else height = width / aspect;
    return { x: (x1 + x2 - width) / 2, y: (y1 + y2 - height) / 2, w: width, h: height };
  }

  function setView(next) {
    view = { ...next };
    // A crosshair moved near an edge can leave the viewport after zooming.
    // Keep the next keyboard pin visible in every view, including reset/pan.
    if (cursor) {
      const margin = Math.min(view.w, view.h) * .04;
      cursor = [Math.max(view.x + margin, Math.min(view.x + view.w - margin, cursor[0])), Math.max(view.y + margin, Math.min(view.y + view.h - margin, cursor[1]))];
    }
    svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
    drawPins();
  }

  function drawPins() {
    const layer = $('pins');
    layer.replaceChildren();
    if (!view) return;
    const unit = view.w / Math.max(1, svg.getBoundingClientRect().width);
    if (answer && guess && answer.miles > 0) {
      const a = project(guess), b = project(answer.point);
      element('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'pin-line', 'vector-effect': 'non-scaling-stroke' }, layer);
    }
    if (answer) {
      const [x, y] = project(answer.point);
      element('circle', { cx: x, cy: y, r: 7 * unit, class: 'answer-pin', 'vector-effect': 'non-scaling-stroke' }, layer);
    }
    if (guess) {
      const [x, y] = project(guess);
      element('circle', { cx: x, cy: y, r: 7 * unit, class: 'guess-pin', 'vector-effect': 'non-scaling-stroke' }, layer);
      element('circle', { cx: x, cy: y, r: 2 * unit, fill: 'var(--surface)' }, layer);
    }
    if (keyboardCursor && cursor && phase === 'guessing') {
      const [x, y] = cursor, r = 13 * unit;
      element('path', { d: `M${x-r},${y}H${x+r}M${x},${y-r}V${y+r}`, class: 'crosshair', 'vector-effect': 'non-scaling-stroke' }, layer);
    }
  }

  function zoom(factor, center = [view.x + view.w / 2, view.y + view.h / 2]) {
    const newWidth = Math.max(homeView.w / 25, Math.min(homeView.w * 1.5, view.w * factor));
    const ratio = newWidth / view.w;
    setView({ x: center[0] - (center[0] - view.x) * ratio, y: center[1] - (center[1] - view.y) * ratio, w: newWidth, h: view.h * ratio });
  }

  function screenPoint(event) {
    const point = svg.createSVGPoint();
    point.x = event.clientX; point.y = event.clientY;
    const transform = svg.getScreenCTM();
    if (!transform) return [view.x + view.w / 2, view.y + view.h / 2];
    const mapped = point.matrixTransform(transform.inverse());
    return [mapped.x, mapped.y];
  }

  function placePin(point) {
    if (phase !== 'guessing') return;
    guess = unproject(point);
    $('primary').disabled = false;
    $('feedback').replaceChildren();
    const message = document.createElement('small');
    message.textContent = 'Pin placed. Move it, or lock it in.';
    $('feedback').appendChild(message);
    drawPins();
  }

  function startGame() {
    filter = $('borough').value;
    const pool = playable.filter(area => filter === 'all' || area.borough === filter);
    deck = shuffle(pool).slice(0, ROUNDS);
    round = 0; history = []; guess = null; answer = null;
    $('results').hidden = true;
    $('pool-count').textContent = `${pool.length} neighborhoods. ${filter === 'all' ? 'One city.' : 'One borough.'}`;
    $('map-heading').textContent = filter === 'all' ? 'NEW YORK CITY' : filter === 'Bronx' ? 'THE BRONX' : filter.toUpperCase();
    for (const area of areas) paths.get(area.id).classList.toggle('dim', filter !== 'all' && area.borough !== filter);
    homeView = fit(areas.filter(area => filter === 'all' || area.borough === filter));
    updateStats();
    showRound();
  }

  function showRound() {
    phase = 'guessing'; guess = null; answer = null; keyboardCursor = false;
    const target = deck[round];
    $('target').textContent = target.name;
    $('borough-hint').textContent = target.borough === 'Bronx' ? 'THE BRONX' : target.borough.toUpperCase();
    $('round-label').textContent = `ROUND ${String(round + 1).padStart(2, '0')} / ${ROUNDS}`;
    $('instruction').textContent = 'Drop a pin where you think it is. You can move it before locking in.';
    $('feedback').replaceChildren(); $('reveal').replaceChildren();
    $('map-note').textContent = 'NO LABELS. JUST LOCAL KNOWLEDGE.';
    $('primary').textContent = 'Lock in guess ↗'; $('primary').disabled = true;
    $('skip').hidden = false; $('skip').disabled = false;
    setView(homeView);
    cursor = [view.x + view.w / 2, view.y + view.h / 2];
  }

  function distanceText(miles) {
    if (miles === 0) return '0.00 mi off';
    return `${miles < .005 ? '<0.01' : miles.toFixed(2)} mi off`;
  }

  // Find an interior point for the reveal marker. It does not affect scoring.
  function interiorPoint(area) {
    const [x1, y1, x2, y2] = bounds([area]);
    const center = [(x1 + x2) / 2, (y1 + y2) / 2];
    if (contains(unproject(center), area.polygons)) return unproject(center);
    for (let steps = 8; steps <= 32; steps *= 2) {
      for (let i = 1; i < steps; i++) for (let j = 1; j < steps; j++) {
        const point = unproject([x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * j / steps]);
        if (contains(point, area.polygons)) return point;
      }
    }
    return area.polygons[0][0][0];
  }

  function reveal(skipped = false) {
    if (phase !== 'guessing' || (!skipped && !guess)) return;
    const target = deck[round];
    phase = 'revealed'; keyboardCursor = false;
    if (skipped) guess = null;
    answer = skipped ? { point: interiorPoint(target), miles: null } : nearestPoint(guess, target.polygons);
    const points = skipped ? 0 : score(answer.miles);
    history.push({ target, points, miles: answer.miles, skipped });
    element('path', { d: pathFor(target), class: 'target-area', 'fill-rule': 'evenodd', 'aria-hidden': 'true' }, $('reveal'));
    $('feedback').replaceChildren();
    const headline = document.createElement('strong');
    headline.textContent = skipped ? 'One for next time.' : answer.miles === 0 ? 'Right in the neighborhood.' : distanceText(answer.miles);
    const detail = document.createElement('small');
    detail.textContent = skipped ? 'Revealed on the map · +0 points' : `${answer.miles === 0 ? '0.00 mi off · ' : ''}+${points.toLocaleString()} points${answer.miles === 0 ? '' : ' · to the nearest edge'}`;
    $('feedback').append(headline, detail);
    $('instruction').textContent = `The green outline is ${target.name}. ${skipped ? 'Take a look before moving on.' : 'Orange is your guess.'}`;
    $('map-note').textContent = 'GREEN OUTLINE = THE ACTUAL AREA';
    $('primary').textContent = round === ROUNDS - 1 ? 'See my results ↗' : 'Next neighborhood →';
    $('primary').disabled = false; $('skip').hidden = true;
    updateStats();
    setView(fit([target], guess));
  }

  function finish() {
    phase = 'finished';
    const total = totalScore();
    try {
      if (total > bestScore()) localStorage.setItem(`nyc-neighborhood-best-v1-${filter}`, String(total));
    } catch { /* Private browsing or full storage must not interrupt a game. */ }
    updateStats();
    $('target').textContent = total >= 8000 ? 'A true local.' : total >= 5000 ? 'You know your way around.' : 'More city to discover.';
    $('round-label').textContent = 'TEN ROUNDS. ONE CITY.';
    $('borough-hint').textContent = 'GAME COMPLETE';
    $('instruction').textContent = 'Your neighborhood report is below. Try another borough, or take another lap.';
    $('feedback').replaceChildren();
    const headline = document.createElement('strong'); headline.textContent = `${total.toLocaleString()} / 10,000`;
    $('feedback').appendChild(headline);
    $('primary').textContent = 'Play again ↗';
    $('map-note').textContent = 'YOUR LAST ROUND, REVEALED';
    const inside = history.filter(item => !item.skipped && item.miles === 0).length;
    $('result-summary').textContent = `${inside} of ${ROUNDS} pins inside the target area. ${filter === 'all' ? 'All five boroughs' : filter} session.`;
    const list = $('round-results'); list.replaceChildren();
    history.forEach((item, index) => {
      const row = document.createElement('li');
      const number = document.createElement('span'); number.className = 'round-number'; number.textContent = String(index + 1).padStart(2, '0');
      const label = document.createElement('span'); label.textContent = item.target.name;
      const subtitle = document.createElement('small'); subtitle.textContent = `${item.target.borough} · ${item.skipped ? 'Revealed' : distanceText(item.miles)}`;
      label.appendChild(subtitle);
      const points = document.createElement('b'); points.textContent = `${item.points.toLocaleString()} pts`;
      row.append(number, label, points); list.appendChild(row);
    });
    $('results').hidden = false;
    $('target').focus({ preventScroll: true });
  }

  $('primary').addEventListener('click', () => {
    if (phase === 'guessing') reveal();
    else if (phase === 'revealed') {
      if (round === ROUNDS - 1) finish();
      else { round++; showRound(); $('target').focus({ preventScroll: true }); }
    } else { startGame(); $('target').focus({ preventScroll: true }); }
  });
  $('skip').addEventListener('click', () => reveal(true));
  $('restart').addEventListener('click', () => { startGame(); $('target').focus({ preventScroll: true }); });
  $('borough').addEventListener('change', startGame);
  $('zoom-in').addEventListener('click', () => zoom(.7));
  $('zoom-out').addEventListener('click', () => zoom(1 / .7));
  $('reset-view').addEventListener('click', () => {
    setView(homeView); cursor = [view.x + view.w / 2, view.y + view.h / 2]; drawPins();
  });

  svg.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    svg.focus({ preventScroll: true });
    keyboardCursor = false;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, view: { ...view }, moved: false };
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener('pointermove', event => {
    if (!gesture || gesture.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    if (Math.hypot(dx, dy) > 6) gesture.moved = true;
    if (!gesture.moved) return;
    const rect = svg.getBoundingClientRect();
    setView({ ...gesture.view, x: gesture.view.x - dx / rect.width * gesture.view.w, y: gesture.view.y - dy / rect.height * gesture.view.h });
  });
  svg.addEventListener('pointerup', event => {
    if (!gesture || gesture.id !== event.pointerId) return;
    const moved = gesture.moved; gesture = null;
    if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
    if (!moved) placePin(screenPoint(event));
  });
  const cancelGesture = () => { gesture = null; };
  svg.addEventListener('pointercancel', cancelGesture);
  svg.addEventListener('lostpointercapture', cancelGesture);
  svg.addEventListener('wheel', event => {
    event.preventDefault();
    zoom(event.deltaY > 0 ? 1.15 : 1 / 1.15, screenPoint(event));
  }, { passive: false });
  svg.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (directions[event.key] && phase === 'guessing') {
      event.preventDefault();
      if (!keyboardCursor || !cursor) cursor = [view.x + view.w / 2, view.y + view.h / 2];
      keyboardCursor = true;
      const direction = directions[event.key], step = view.w * (event.shiftKey ? .06 : .012);
      cursor = [Math.max(view.x, Math.min(view.x + view.w, cursor[0] + direction[0] * step)), Math.max(view.y, Math.min(view.y + view.h, cursor[1] + direction[1] * step))];
      drawPins();
    } else if ((event.key === 'Enter' || event.key === ' ') && phase === 'guessing') {
      event.preventDefault();
      if (!keyboardCursor || !cursor) cursor = [view.x + view.w / 2, view.y + view.h / 2];
      keyboardCursor = true; placePin(cursor);
    } else if (event.key === '+' || event.key === '=') { event.preventDefault(); zoom(.7); }
    else if (event.key === '-') { event.preventDefault(); zoom(1 / .7); }
    else if (event.key === '0') { event.preventDefault(); setView(homeView); }
  });
  svg.addEventListener('blur', () => { keyboardCursor = false; drawPins(); });
  new ResizeObserver(() => {
    const areaList = areas.filter(area => filter === 'all' || area.borough === filter);
    homeView = fit(areaList);
    if (phase === 'guessing' || phase === 'finished') setView(homeView);
    else setView(fit([deck[round]], guess));
  }).observe($('map-wrap'));

  $('borough').disabled = false; $('restart').disabled = false;
  startGame();
})();
