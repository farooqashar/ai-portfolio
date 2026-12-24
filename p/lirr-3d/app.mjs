import * as THREE from 'three';
import { MapControls } from './MapControls.js';
import {
  ALERTS_URL, API, HEADERS, STALE_S, buildSegments, parseAlerts, parseArrivals, parseTrains, predict, project, trackLabel,
} from './data.mjs';

const REFRESH_MS = 10_000;
const MAJOR = new Set(['NYK', 'GCT', 'JAM', 'ATL', 'HVL', 'BTA', 'RON', 'HUN', 'PJN', 'MTK', 'GPT', 'LBH', 'PWS', 'FRY', 'HEM', 'OBY', 'PD', 'WDD']);
const SEARCH_HINTS = { trains: 'Train number or destination', stations: 'Find a station', alerts: 'Search alerts' };
const VIEWS = {
  all: { at: [-73.02, 40.8], distance: 192 },
  city: { at: [-73.91, 40.745], distance: 24 },
  jamaica: { at: [-73.808, 40.699], distance: 7 },
  east: { at: [-72.42, 40.96], distance: 85 },
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clock = (t) => new Date(t * 1000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
const now = () => Date.now() / 1000;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  trains: new Map(), alerts: [], tab: 'trains', query: '', hidden: new Set(),
  selected: null, station: null, board: null, follow: false, updatedAt: 0, error: false,
};

const network = await fetch('network.json').then((r) => r.json()).catch((error) => {
  $('feed').className = 'bad';
  $('feed').lastElementChild.textContent = 'The map data did not load. Refresh to try again.';
  throw error;
});
const segments = buildSegments(network.routes);
const stationByCode = new Map(network.stations.map((s) => [s.code, { ...s, ...project(s.lon, s.lat) }]));
const stationName = (code) => stationByCode.get(code)?.name || code;
const routeFor = (branch) => network.routes.find((r) => branch && r.name.startsWith(branch));
// A few trains arrive without details, and their headsign is station codes such as "MQA > NYK".
const title = (t) => (t.headsign.includes(' > ') ? t.headsign.replace(/\b[A-Z]{2,3}\b/g, stationName).replace(' > ', ' to ') : t.headsign);
const colorFor = (branch) => routeFor(branch)?.color || '#94a3b8';
const visible = (train) => !train.canceled && !state.hidden.has(routeFor(train.branch)?.name);

/* ---------- 3D scene ---------- */

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('map'), antialias: true });
} catch {
  renderer = null;
  document.body.insertAdjacentHTML('beforeend', '<p class="fatal">3D graphics are unavailable in this browser. The train, station and alert lists still work.</p>');
}
const scene = new THREE.Scene();
scene.background = new THREE.Color('#070b16');
scene.fog = new THREE.Fog('#070b16', 260, 620);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 900);
const controls = new MapControls(camera, $('map'));
controls.enableDamping = !still;
controls.minDistance = 2;
controls.maxDistance = 340;
controls.maxPolarAngle = 1.3;
scene.add(new THREE.HemisphereLight('#cfe0ff', '#1a2238', 2.2));
const sun = new THREE.DirectionalLight('#ffffff', 1.4);
sun.position.set(-40, 80, 30);
scene.add(sun);

// Land: county outlines extruded just below the tracks, which sit at y = 0.
const landTop = new THREE.MeshLambertMaterial({ color: '#17223d' });
const landSide = new THREE.MeshLambertMaterial({ color: '#0e1528' });
const coast = new THREE.LineBasicMaterial({ color: '#3d5a94', transparent: true, opacity: 0.7 });
for (const ring of network.land) {
  const points = ring.map(([lon, lat]) => {
    const p = project(lon, lat);
    return new THREE.Vector2(p.x, -p.z);
  });
  const land = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(points), { depth: 0.6, bevelEnabled: false }), [landTop, landSide]);
  land.rotation.x = -Math.PI / 2;
  land.position.y = -0.65;
  scene.add(land);
  const outline = new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(p.x, -0.045, -p.y)));
  scene.add(new THREE.LineLoop(outline, coast));
}
const grid = new THREE.GridHelper(600, 120, '#15213f', '#0f1830');
grid.position.y = -0.66;
scene.add(grid);

// Tracks are ribbons whose width is set in the shader, so they stay legible at any zoom.
const widths = [];
function ribbon(lines, color, width, opacity, y) {
  const position = [];
  const offset = [];
  const index = [];
  for (const line of lines) {
    const points = line.map(([lon, lat]) => project(lon, lat));
    const base = position.length / 3;
    points.forEach((p, i) => {
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(points.length - 1, i + 1)];
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / length;
      const nz = (b.x - a.x) / length;
      position.push(p.x, y, p.z, p.x, y, p.z);
      offset.push(nx, 0, nz, -nx, 0, -nz);
      if (i) {
        const v = base + i * 2;
        index.push(v - 2, v - 1, v, v - 1, v + 1, v);
      }
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('side', new THREE.Float32BufferAttribute(offset, 3));
  geometry.setIndex(index);
  const uniform = { value: width };
  widths.push({ uniform, width });
  const material = new THREE.ShaderMaterial({
    uniforms: { uWidth: uniform, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
    vertexShader: 'attribute vec3 side; uniform float uWidth; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position + side * uWidth, 1.0); }',
    fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; void main() { gl_FragColor = vec4(uColor, uOpacity); \n#include <colorspace_fragment>\n }',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}
const routeGroups = new Map(network.routes.map((route, i) => {
  const group = new THREE.Group();
  group.add(ribbon(route.lines, route.color, 2.6, 0.16, 0.002 + i * 0.001), ribbon(route.lines, route.color, 0.8, 0.95, 0.02 + i * 0.001));
  scene.add(group);
  return [route.name, group];
}));

const dots = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 0.5, 16), new THREE.MeshBasicMaterial({ color: '#dbe6ff' }), stationByCode.size);
dots.frustumCulled = false;
scene.add(dots);
const dummy = new THREE.Object3D();

const carGeometry = new THREE.BoxGeometry(0.21, 0.2, 0.27);
const noseGeometry = new THREE.ConeGeometry(0.12, 0.18, 4);
const beadGeometry = new THREE.SphereGeometry(1, 16, 12);
const beadMaterials = new Map();
const windowGeometry = new THREE.BoxGeometry(0.216, 0.055, 0.22);
const windowMaterial = new THREE.MeshBasicMaterial({ color: '#fff3c4' });
const bodyMaterials = new Map();
const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, transparent: true, depthTest: false }));
ring.rotation.x = -Math.PI / 2;
ring.visible = false;
scene.add(ring);

function trainMesh(train) {
  const color = colorFor(train.branch);
  if (!bodyMaterials.has(color)) bodyMaterials.set(color, new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.45 }));
  const group = new THREE.Group();
  const count = Math.min(12, Math.max(2, train.cars.length || 6));
  for (let i = 0; i < count; i++) {
    const car = new THREE.Mesh(carGeometry, bodyMaterials.get(color));
    car.add(new THREE.Mesh(windowGeometry, windowMaterial));
    car.position.set(0, 0.13, (i - (count - 1) / 2) * 0.3);
    group.add(car);
  }
  const nose = new THREE.Mesh(noseGeometry, windowMaterial);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.13, count * 0.15 + 0.09);
  group.add(nose);
  group.userData.count = count;
  if (!beadMaterials.has(color)) beadMaterials.set(color, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.45) }));
  group.userData.bead = new THREE.Mesh(beadGeometry, beadMaterials.get(color));
  group.add(group.userData.bead);
  return group;
}

function removeMesh(train) {
  if (train.mesh) scene.remove(train.mesh);
}

/* ---------- camera ---------- */

let flight = null;
function fly(x, z, distance, lengthwise = false) {
  // Portrait screens need to back away to fit the same stretch of track.
  const d = distance * (lengthwise ? 1.1 : Math.max(1, 0.8 / camera.aspect) ** 0.7);
  const target = new THREE.Vector3(x, 0, z);
  // The island runs a little north of east: level on wide screens, up the screen on tall ones.
  const position = lengthwise
    ? new THREE.Vector3(x - d * 0.67, d * 0.72, z + d * 0.167)
    : new THREE.Vector3(x + d * 0.167, d * 0.72, z + d * 0.67);
  flight = { target, position };
  if (still) {
    controls.target.copy(target);
    camera.position.copy(position);
    flight = null;
  }
}
function view(name) {
  state.follow = false;
  const { at, distance } = VIEWS[name];
  const p = project(...at);
  fly(p.x, p.z, distance, name === 'all' && camera.aspect < 0.8);
}
controls.addEventListener('start', () => {
  flight = null;
  if (state.follow) {
    state.follow = false;
    renderDetail();
  }
});

/* ---------- labels and picking ---------- */

const labels = new Map();
function label(key, text, className) {
  let el = labels.get(key);
  if (!el) {
    el = document.createElement('span');
    $('labels').append(el);
    labels.set(key, el);
  }
  if (el.textContent !== text) el.textContent = text;
  el.className = className;
  return el;
}

const vector = new THREE.Vector3();
function screen(x, z, y = 0.2) {
  vector.set(x, y, z).project(camera);
  if (vector.z > 1) return null;
  return { x: ((vector.x + 1) / 2) * innerWidth, y: ((1 - vector.y) / 2) * innerHeight };
}

function drawLabels(distance) {
  const taken = [];
  const used = new Set();
  const place = (key, text, className, at, force, color, lift = 22) => {
    if (!at || at.x < 0 || at.y < 0 || at.x > innerWidth || at.y > innerHeight) return;
    const width = text.length * 6.5 + 14;
    const box = [at.x - width / 2, at.y - lift, at.x + width / 2, at.y - lift + 16];
    if (!force && taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) return;
    taken.push(box);
    used.add(key);
    const el = label(key, text, className);
    if (color) el.style.setProperty('--c', color);
    el.style.transform = `translate(${at.x}px, ${at.y - lift}px) translateX(-50%)`;
    el.hidden = false;
  };
  const chosen = state.trains.get(state.selected);
  if (chosen?.at && visible(chosen)) place(chosen.id, chosen.num, 'train selected', screen(chosen.at.x, chosen.at.z, 0.3), true, colorFor(chosen.branch));
  const station = stationByCode.get(state.station);
  if (station) place(station.code, station.name, 'selected', screen(station.x, station.z), true, null, -8);
  const stations = (major) => {
    for (const s of stationByCode.values()) {
      if (s.code !== state.station && MAJOR.has(s.code) === major && (major || distance < 30)) place(s.code, s.name, '', screen(s.x, s.z), false, null, -8);
    }
  };
  stations(true);
  if (distance < 45) {
    for (const t of state.trains.values()) {
      if (t.id !== state.selected && t.at && visible(t)) place(t.id, t.num, 'train', screen(t.at.x, t.at.z, 0.3), false, colorFor(t.branch));
    }
  }
  stations(false);
  for (const [key, el] of labels) if (!used.has(key)) el.hidden = true;
}

let down = null;
$('map').addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
$('map').addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
  const nearest = (items) => items.reduce((best, item) => {
    const at = item.at && screen(item.at.x, item.at.z);
    const d = at ? Math.hypot(at.x - e.clientX, at.y - e.clientY) : Infinity;
    return d < best.d ? { d, item } : best;
  }, { d: 22, item: null }).item;
  const train = nearest([...state.trains.values()].filter(visible));
  if (train) return selectTrain(train.id, false);
  const station = nearest([...stationByCode.values()].map((s) => ({ code: s.code, at: s })));
  if (station) selectStation(station.code, false);
});

/* ---------- frame loop ---------- */

function resize() {
  if (!renderer) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  // On wide screens, centre the map in the space left of the panel.
  if (innerWidth > 720) camera.setViewOffset(innerWidth, innerHeight, 120, 0, innerWidth, innerHeight);
  else camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.16, innerWidth, innerHeight);
}

let last = performance.now();
let predictedAt = 0;
function frame(time) {
  const dt = Math.min(0.1, (time - last) / 1000);
  last = time;
  const ease = still ? 1 : 1 - Math.exp(-dt * 2);
  const recompute = time - predictedAt > 250;
  if (recompute) predictedAt = time;

  if (flight) {
    const k = 1 - Math.exp(-dt * 4);
    controls.target.lerp(flight.target, k);
    camera.position.lerp(flight.position, k);
    if (camera.position.distanceTo(flight.position) < 0.05) flight = null;
  }
  const distance = camera.position.distanceTo(controls.target);
  // Trains and stations are drawn larger than life when zoomed out, or they would be invisible.
  const scale = THREE.MathUtils.clamp(distance / 70, 0.18, 0.95);
  const width = THREE.MathUtils.clamp(distance * 0.0021, 0.012, 0.25);
  for (const w of widths) w.uniform.value = w.width * width;

  let i = 0;
  for (const s of stationByCode.values()) {
    dummy.position.set(s.x, 0.03, s.z);
    const size = width * (s.code === state.station ? 2.6 : MAJOR.has(s.code) ? 1.5 : 1);
    dummy.scale.set(size, Math.min(0.2, width), size);
    dummy.updateMatrix();
    dots.setMatrixAt(i++, dummy.matrix);
  }
  dots.instanceMatrix.needsUpdate = true;

  ring.visible = false;
  for (const train of state.trains.values()) {
    if (recompute || !train.target) train.target = predict(train, segments, now());
    const t = train.target;
    if (!train.at) train.at = { x: t.x, z: t.z };
    const before = { x: train.at.x, z: train.at.z };
    train.at.x += (t.x - train.at.x) * ease;
    train.at.z += (t.z - train.at.z) * ease;
    const mesh = train.mesh;
    mesh.visible = visible(train);
    mesh.position.set(train.at.x, 0, train.at.z);
    mesh.rotation.y = Math.atan2(t.dx, t.dz);
    const stale = now() - train.seenAt > STALE_S;
    const size = scale * (stale ? 0.6 : 1) * (train.id === state.selected ? 1.35 : 1);
    mesh.scale.setScalar(size);
    // From far off the cars are too small to spot, so each train also carries a bead.
    const { bead } = mesh.userData;
    bead.visible = distance > 45;
    bead.scale.setScalar((distance * (stale ? 0.002 : 0.0038)) / size);
    bead.position.y = 0.25 + (distance * 0.004) / size;
    if (train.id === state.selected && mesh.visible) {
      ring.visible = true;
      ring.position.set(train.at.x, 0.06, train.at.z);
      ring.scale.setScalar(scale * (mesh.userData.count * 0.19 + 0.2) * (still ? 1 : 1 + Math.sin(time / 300) * 0.06));
      if (state.follow) {
        const shift = new THREE.Vector3(train.at.x - before.x, 0, train.at.z - before.z);
        camera.position.add(shift);
        controls.target.add(shift);
        flight?.position.add(shift);
        flight?.target.add(shift);
      }
    }
  }
  controls.update();
  camera.updateMatrixWorld();
  renderer.render(scene, camera);
  drawLabels(distance);
}

/* ---------- panel ---------- */

function selectTrain(id, move = true) {
  const train = state.trains.get(id);
  if (!train) return;
  Object.assign(state, { selected: id, station: null, board: null, follow: false, tab: 'trains' });
  if (move) {
    const at = train.at || project(train.lon, train.lat);
    fly(at.x, at.z, 9);
  }
  history.replaceState(null, '', `?train=${encodeURIComponent(train.num)}`);
  openPanel();
}

async function selectStation(code, move = true) {
  const station = stationByCode.get(code);
  if (!station) return;
  Object.assign(state, { station: code, selected: null, board: null, follow: false, tab: 'stations' });
  if (move) fly(station.x, station.z, 9);
  history.replaceState(null, '', `?station=${code}`);
  openPanel();
  await loadBoard();
}

async function loadBoard() {
  const code = state.station;
  if (!code) return;
  try {
    const payload = await getJSON(`${API}/arrivals/${encodeURIComponent(code)}`, HEADERS);
    if (state.station === code) state.board = parseArrivals(payload, now(), code);
  } catch (error) {
    console.warn('station board', error);
    if (state.station === code) state.board = 'error';
  }
  renderDetail();
}

function close() {
  Object.assign(state, { selected: null, station: null, board: null, follow: false });
  history.replaceState(null, '', location.pathname);
  render();
}

function openPanel() {
  $('panel').classList.remove('closed');
  $('collapse').setAttribute('aria-expanded', 'true');
  render();
}

function trainRow(t) {
  return `<li><button class="row" data-train="${esc(t.id)}" style="--c:${colorFor(t.branch)}"><i></i>
    <span>${esc(title(t))}<small>#${esc(t.num)} · ${esc(t.branch || 'LIRR')}</small></span>
    <em class="${t.status.level}">${esc(t.status.label)}</em></button></li>`;
}

function renderList() {
  const q = state.query.trim().toLowerCase();
  let html = '';
  if (state.tab === 'trains') {
    const trains = [...state.trains.values()]
      .filter((t) => visible(t) && `${t.num} ${title(t)} ${t.branch}`.toLowerCase().includes(q))
      .sort((a, b) => b.delay - a.delay);
    html = trains.map(trainRow).join('') || `<li class="muted row">${state.updatedAt ? 'No trains match.' : 'Waiting for live data…'}</li>`;
  } else if (state.tab === 'stations') {
    html = network.stations.filter((s) => s.name.toLowerCase().includes(q))
      .map((s) => `<li><button class="row" data-station="${s.code}" style="--c:#6ea8ff"><i></i><span>${esc(s.name)}</span><em class="muted">${s.code}</em></button></li>`).join('');
  } else {
    const alerts = (state.alerts || []).filter((a) => `${a.type} ${a.header}`.toLowerCase().includes(q));
    html = alerts.map((a) => `<li class="alert"><b>${esc(a.type)}</b><p>${esc(a.header)}</p>${a.text ? `<details><summary>More</summary><p>${esc(a.text)}</p></details>` : ''}</li>`).join('')
      || `<li class="muted row">${state.alerts === null ? 'Alerts are unavailable right now.' : 'No active alerts.'}</li>`;
  }
  $('list').innerHTML = html;
}

function detailTrain(t) {
  const upcoming = t.stops.filter((s) => !s.done);
  const age = Math.max(0, Math.round(now() - t.seenAt));
  const stops = upcoming.map((s) => {
    const track = trackLabel(s).text;
    return `<li><span>${esc(stationName(s.code))}<small class="muted">${esc(track)}</small></span><span>${s.time ? clock(s.time) : ''}</span></li>`;
  }).join('');
  const cars = t.cars.map((c) => `<span class="${esc(c.loading)}" title="Car ${esc(c.number)}: ${esc(String(c.loading || 'no data').replaceAll('_', ' ').toLowerCase())}${c.restroom ? ', restroom' : ''}${c.quiet ? ', quiet car' : ''}">${c.locomotive ? '🚂' : c.restroom ? 'WC' : '·'}</span>`).join('');
  return `<h2><span>${esc(title(t))}</span><button data-close aria-label="Close">✕</button></h2>
    <div><b class="${t.status.level}">${esc(t.status.label)}</b> · Train ${esc(t.num)} · ${esc(t.branch || 'LIRR')}</div>
    <div class="muted">${t.speed > 1 ? `${Math.round(t.speed)} mph` : 'Stopped'} · ${t.source === 'GPS' ? 'GPS' : 'Signal/operator position'} ${age < STALE_S ? `${age}s ago` : `${Math.round(age / 60)} min ago`}</div>
    <div class="actions"><button data-follow aria-pressed="${state.follow}">${state.follow ? 'Following' : 'Follow train'}</button></div>
    ${cars ? `<h3>${t.cars.length} cars ${esc(t.fleet)} · crowding</h3><div class="cars">${cars}</div>` : ''}
    <h3>Next stops</h3><ul class="stops">${stops || `<li class="muted">${t.stops.length ? 'At the end of its run.' : 'Stops not reported for this train.'}</li>`}</ul>`;
}

function detailStation(code) {
  let body = '<li class="muted">Loading departures…</li>';
  if (state.board === 'error') body = '<li class="bad">Departures did not load. Retrying shortly.</li>';
  else if (state.board) {
    body = state.board.slice(0, 14).map((a) => {
      const text = `<span>${clock(a.expected)} to ${esc(stationName(a.destination) || 'end of line')}<small class="muted">#${esc(a.num)} ${esc(a.track.text)}</small></span><span class="${a.status.level}">${esc(a.status.label)}</span>`;
      return `<li>${text}${state.trains.has(a.id) ? `<button data-train="${esc(a.id)}" aria-label="Show train ${esc(a.num)} on the map">◎</button>` : ''}</li>`;
    }).join('') || '<li class="muted">No upcoming trains.</li>';
  }
  return `<h2><span>${esc(stationName(code))}</span><button data-close aria-label="Close">✕</button></h2><ul class="stops">${body}</ul>`;
}

function renderDetail() {
  const train = state.trains.get(state.selected);
  const html = train ? detailTrain(train) : state.station ? detailStation(state.station) : '';
  const el = $('detail');
  const key = train?.id || state.station || '';
  const scroll = el.dataset.key === key ? el.scrollTop : 0;
  el.hidden = !html;
  el.innerHTML = html;
  el.dataset.key = key;
  el.scrollTop = scroll;
}

function render() {
  for (const button of document.querySelectorAll('[data-tab]')) button.setAttribute('aria-pressed', button.dataset.tab === state.tab);
  $('search').placeholder = SEARCH_HINTS[state.tab];
  const running = [...state.trains.values()].filter((t) => !t.canceled);
  const rated = running.filter((t) => t.status.level !== 'none');
  const late = rated.filter((t) => t.status.level !== 'ok').length;
  $('count').textContent = state.updatedAt ? running.length : '–';
  $('ontime').textContent = rated.length ? `${Math.round((100 * (rated.length - late)) / rated.length)}%` : '–';
  $('late').textContent = state.updatedAt ? late : '–';
  $('alert-count').textContent = state.alerts?.length || '';
  renderList();
  renderDetail();
}

function renderFeed() {
  const age = Math.round(now() - state.updatedAt);
  const stale = state.error || age > 45;
  $('feed').className = !state.updatedAt ? (state.error ? 'bad' : '') : stale ? 'bad' : 'ok';
  $('feed').lastElementChild.textContent = !state.updatedAt
    ? (state.error ? 'Live feed unreachable. Retrying…' : 'Connecting…')
    : `${stale ? 'Feed interrupted · last data' : 'Live · updated'} ${age < 90 ? `${age}s` : `${Math.round(age / 60)} min`} ago`;
}

$('panel').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  const { tab, train, station } = button.dataset;
  if (tab) {
    state.tab = tab;
    state.query = $('search').value = '';
    Object.assign(state, { selected: null, station: null, board: null, follow: false });
    history.replaceState(null, '', location.pathname);
    openPanel();
  } else if (train) selectTrain(train);
  else if (station) selectStation(station);
  else if ('close' in button.dataset) close();
  else if ('follow' in button.dataset) {
    state.follow = !state.follow;
    const at = state.trains.get(state.selected)?.at;
    if (state.follow && at) fly(at.x, at.z, 6);
    renderDetail();
  } else if (button.id === 'collapse') {
    const closed = $('panel').classList.toggle('closed');
    button.setAttribute('aria-expanded', String(!closed));
  }
});
$('search').addEventListener('input', (e) => {
  state.query = e.target.value;
  renderList();
});
$('views').addEventListener('click', (e) => e.target.dataset.view && view(e.target.dataset.view));
addEventListener('keydown', (e) => e.key === 'Escape' && close());

$('branches').innerHTML = network.routes.filter((r) => r.lines.length)
  .map((r) => `<button aria-pressed="true" data-route="${esc(r.name)}" style="--c:${r.color}">${esc(r.name.replace(/ (Branch|Service|Zone)$/, ''))}</button>`).join('');
$('branches').addEventListener('click', (e) => {
  const name = e.target.dataset.route;
  if (!name) return;
  if (!state.hidden.delete(name)) state.hidden.add(name);
  e.target.setAttribute('aria-pressed', String(!state.hidden.has(name)));
  routeGroups.get(name).visible = !state.hidden.has(name);
  render();
});

/* ---------- live data ---------- */

async function getJSON(url, headers) {
  const response = await fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return response.json();
}

async function loadTrains() {
  try {
    const trains = parseTrains(await getJSON(`${API}/locations?railroad=LIRR`, HEADERS));
    const seen = new Set();
    for (const next of trains) {
      const old = state.trains.get(next.id);
      seen.add(next.id);
      if (old && old.branch === next.branch && old.cars.length === next.cars.length) {
        state.trains.set(next.id, Object.assign(old, next, { target: null }));
      } else {
        if (old) removeMesh(old);
        next.mesh = trainMesh(next);
        next.at = old?.at;
        scene.add(next.mesh);
        state.trains.set(next.id, next);
      }
    }
    for (const [id, train] of state.trains) {
      if (!seen.has(id)) {
        removeMesh(train);
        state.trains.delete(id);
      }
    }
    state.updatedAt = now();
    state.error = false;
  } catch (error) {
    console.warn('train feed', error);
    state.error = true;
  }
}

async function loadAlerts() {
  try {
    state.alerts = parseAlerts(await getJSON(ALERTS_URL), now());
  } catch (error) {
    console.warn('alerts feed', error);
    state.alerts = null;
  }
}

let timer;
let polling = false;
let alertsAt = 0;
async function poll() {
  clearTimeout(timer);
  if (polling || document.hidden) return;
  polling = true;
  const jobs = [loadTrains()];
  if (now() - alertsAt > 60) {
    alertsAt = now();
    jobs.push(loadAlerts());
  }
  await Promise.all(jobs);
  // Keep the list where the reader left it across refreshes.
  const scroll = [$('list').scrollTop, $('detail').scrollTop];
  const open = [...document.querySelectorAll('.alert details')].map((d) => d.open);
  render();
  document.querySelectorAll('.alert details').forEach((d, i) => { d.open = open[i] || false; });
  [$('list').scrollTop, $('detail').scrollTop] = scroll;
  renderFeed();
  if (state.station) loadBoard();
  polling = false;
  timer = setTimeout(poll, REFRESH_MS);
}
document.addEventListener('visibilitychange', poll);
addEventListener('online', poll);
setInterval(renderFeed, 1000);

if (renderer) {
  resize();
  addEventListener('resize', resize);
  view('all');
  if (flight) {
    camera.position.copy(flight.position);
    controls.target.copy(flight.target);
    flight = null;
  }
  renderer.setAnimationLoop(frame);
}
if (innerWidth <= 720) $('panel').classList.add('closed');
render();

const wanted = new URLSearchParams(location.search);
await poll();
if (wanted.has('station')) selectStation(wanted.get('station').toUpperCase());
else if (wanted.has('train')) selectTrain([...state.trains.values()].find((t) => t.num === wanted.get('train'))?.id);
