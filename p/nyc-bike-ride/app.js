import { createRide, createCollision, stepRide, spawnRide, nearestRoad, unproject, project, STARTS } from './ride.mjs';
import { buildWorld } from './world.mjs';

const $ = id => document.getElementById(id);
const root = $('experience'), canvas = $('city'), ride = createRide();
const keys = new Set(), touch = new Set();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let world, data, collision, selected = 'flatiron', cameraMode = 0, blueHour = false, started = false;
let previousTime = 0, mapTimer = 0, toastTimer, lastCollision = -10, lastMapX = Infinity, lastMapZ = Infinity;
let controlsReady = false;

function focusRide() { canvas.focus({ preventScroll: true }); }
function clearInput() {
  keys.clear(); touch.clear();
  document.querySelectorAll('[data-control]').forEach(button => button.classList.remove('held'));
}
function notify(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3300);
}
function setRunning(running) {
  ride.running = started && running;
  clearInput();
  $('pause-symbol').textContent = ride.running ? 'Ⅱ' : '▷';
  $('pause').setAttribute('aria-label', ride.running ? 'Pause ride' : 'Resume ride');
  $('ride-state').textContent = ride.running ? 'OUT FOR A RIDE' : 'TAKING A BREATHER';
}
function chooseStart(key, announce = true) {
  if (!controlsReady) return;
  selected = key;
  const start = spawnRide(ride, key, data.roads, collision);
  document.querySelectorAll('[data-start]').forEach(button => {
    const active = button.dataset.start === key;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  root.classList.remove('locations-open');
  $('change-start').setAttribute('aria-expanded', 'false');
  $('neighborhood').textContent = start.label.toUpperCase();
  updateHUD(); drawMap();
  if (started) { setRunning(true); focusRide(); }
  if (announce) notify(`A fresh start in ${start.label}.`);
}
function changeCamera() {
  if (!controlsReady) return;
  cameraMode = (cameraMode + 1) % 3;
  root.classList.toggle('follow', cameraMode === 1);
  root.classList.toggle('overview', cameraMode === 2);
  const label = ['Handlebars', 'Follow the bike', 'City from above'][cameraMode];
  $('camera-label').textContent = label;
  $('camera').setAttribute('aria-label', `Change camera, currently ${label.toLowerCase()}`);
  notify(label); focusRide();
}
function changeLight() {
  if (!controlsReady) return;
  blueHour = !blueHour; world.setNight(blueHour);
  document.body.classList.toggle('blue-hour', blueHour);
  $('light-label').textContent = blueHour ? 'Blue hour' : 'Golden hour';
  $('light').setAttribute('aria-label', blueHour ? 'Switch to golden hour' : 'Switch to blue hour');
  notify(blueHour ? 'The city at blue hour.' : 'A little golden-hour glow.'); focusRide();
}

$('start').addEventListener('click', () => {
  if (!controlsReady) return;
  started = true; root.classList.add('riding');
  $('intro').inert = true; $('ride-status').hidden = false; $('pause').hidden = false;
  setRunning(true); focusRide();
  notify(matchMedia('(pointer: coarse)').matches ? 'Hold PEDAL to ride. Use the arrows to steer.' : 'Hold W or ↑ to pedal. A / D to steer.');
});
$('pause').addEventListener('click', () => { setRunning(!ride.running); focusRide(); });
$('camera').addEventListener('click', changeCamera);
$('light').addEventListener('click', changeLight);
$('reset').addEventListener('click', () => { chooseStart(selected); focusRide(); });
$('change-start').setAttribute('aria-expanded', 'false');
$('change-start').addEventListener('click', () => {
  const open = root.classList.toggle('locations-open');
  $('change-start').setAttribute('aria-expanded', String(open));
  setRunning(!open); focusRide();
});
document.querySelectorAll('[data-start]').forEach(button => button.addEventListener('click', () => chooseStart(button.dataset.start)));

for (const name of ['help', 'about']) {
  const dialog = $(`${name}-dialog`);
  let resume = false;
  $(name).addEventListener('click', () => { resume = ride.running; setRunning(false); dialog.showModal(); });
  dialog.querySelectorAll('.dialog-close').forEach(button => button.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('close', () => { setRunning(resume); if (started) focusRide(); });
  dialog.addEventListener('click', event => { if (event.target === dialog) {
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  } });
}

const movement = ['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright'];
const isEditing = event => event.composedPath().some(node =>
  ['INPUT','TEXTAREA','SELECT'].includes(node.tagName) || node.isContentEditable);
window.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || isEditing(event) || document.querySelector('dialog[open]')) return;
  // Space belongs to the focused native control; pause only from the riding surface.
  if (event.code === 'Space' && event.composedPath().some(node => node.matches?.('button, a[href], summary, [role="button"]'))) return;
  const key = event.key.toLowerCase();
  if (movement.includes(key)) { event.preventDefault(); keys.add(key); }
  if (event.repeat) return;
  if (event.code === 'Space' && started) { event.preventDefault(); setRunning(!ride.running); }
  if (key === 'c') changeCamera();
  if (key === 'l') changeLight();
  if (key === 'r') chooseStart(selected);
  if (key === 'escape' && started) { setRunning(false); root.classList.remove('locations-open'); }
});
window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
// Capture focus before retargeting/bubbling across the feedback widget's shadow root.
document.addEventListener('focus', event => {
  if (started && (isEditing(event) || event.target.closest?.('[data-feedback-relay]'))) setRunning(false);
}, true);
window.addEventListener('blur', () => { if (started) setRunning(false); clearInput(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && started) setRunning(false); });
document.querySelectorAll('[data-control]').forEach(button => {
  const control = button.dataset.control;
  button.addEventListener('pointerdown', event => {
    event.preventDefault();
    if (!ride.running) return;
    button.setPointerCapture(event.pointerId); touch.add(control); button.classList.add('held');
  });
  const release = () => { touch.delete(control); button.classList.remove('held'); };
  button.addEventListener('pointerup', release); button.addEventListener('pointercancel', release); button.addEventListener('lostpointercapture', release);
  button.addEventListener('contextmenu', event => event.preventDefault());
});

function updateHUD() {
  $('speed').textContent = String(Math.round(ride.speed * 3.6)).padStart(2, '0');
  $('distance').innerHTML = `${(ride.distance / 1000).toFixed(2)} <small>KM</small>`;
  const road = nearestRoad(ride.x, ride.z, data.roads);
  $('street').textContent = road.distance < 42 ? road.street.toUpperCase() : 'TAKING THE LONG WAY';
  const [lon, lat] = unproject(ride.x, ride.z);
  $('coordinates').textContent = `${lat.toFixed(3)}° N · ${Math.abs(lon).toFixed(3)}° W`;
  $('neighborhood').textContent = (lat > 40.748 ? 'MIDTOWN MANHATTAN' : lat > 40.737 ? 'FLATIRON DISTRICT' : lat > 40.733 ? 'UNION SQUARE' : 'GREENWICH VILLAGE');
}

const mapCanvas = $('map'), ctx = mapCanvas.getContext('2d');
// Cache static local geometry; only redraw when the bike has moved noticeably.
const mapBase = document.createElement('canvas'); mapBase.width = 340; mapBase.height = 280;
const mapCtx = mapBase.getContext('2d');
let mapCenterX = 0, mapCenterZ = 0;
const mapScale = .24;
function pathOnMap(context, points) {
  context.beginPath();
  points.forEach(([x,z],i) => context[i ? 'lineTo' : 'moveTo']((x-mapCenterX)*mapScale+170,(z-mapCenterZ)*mapScale+140));
}
function drawMap() {
  if (!data || !ctx) return;
  if (Math.hypot(ride.x-lastMapX,ride.z-lastMapZ)>12) {
    mapCenterX=ride.x;mapCenterZ=ride.z;lastMapX=ride.x;lastMapZ=ride.z;
    mapCtx.fillStyle='#e7e4d5';mapCtx.fillRect(0,0,340,280);
    for (const [,ring] of data.parks) { pathOnMap(mapCtx,ring);mapCtx.closePath();mapCtx.fillStyle='#c6cfa9';mapCtx.fill(); }
    for (const [,width,kind,points] of data.roads) {
      if (kind==='cycleway'||kind==='pedestrian')continue;
      pathOnMap(mapCtx,points);mapCtx.strokeStyle='#f9f6e9';mapCtx.lineWidth=Math.max(1,width*mapScale*.7);mapCtx.stroke();
    }
    for (const start of Object.values(STARTS)) {
      const [x,z]=project(start.point);mapCtx.beginPath();mapCtx.arc((x-mapCenterX)*mapScale+170,(z-mapCenterZ)*mapScale+140,3,0,Math.PI*2);mapCtx.fillStyle='#acb8a0';mapCtx.fill();
    }
  }
  ctx.clearRect(0,0,340,280);ctx.drawImage(mapBase,0,0);
  ctx.save();ctx.translate((ride.x-mapCenterX)*mapScale+170,(ride.z-mapCenterZ)*mapScale+140);
  ctx.fillStyle='#d8553420';ctx.beginPath();ctx.arc(0,0,23,0,Math.PI*2);ctx.fill();
  ctx.rotate(ride.angle);ctx.beginPath();ctx.moveTo(0,-11);ctx.lineTo(7,8);ctx.lineTo(0,4);ctx.lineTo(-7,8);ctx.closePath();ctx.fillStyle='#d85534';ctx.strokeStyle='#fff8e6';ctx.lineWidth=2;ctx.fill();ctx.stroke();ctx.restore();
}

function frame(time) {
  const rawDelta = previousTime ? (time-previousTime)/1000 : 0;
  const delta = Math.min(rawDelta,.1); previousTime=time;
  world.sampleFrame(rawDelta);
  const input = {
    pedal: keys.has('w') || keys.has('arrowup') || touch.has('pedal'),
    brake: keys.has('s') || keys.has('arrowdown') || touch.has('brake'),
    left: keys.has('a') || keys.has('arrowleft') || touch.has('left'),
    right: keys.has('d') || keys.has('arrowright') || touch.has('right'),
  };
  const hit = stepRide(ride,input,delta,collision);
  if(hit && ride.elapsed-lastCollision>4){notify(hit==='edge'?'That’s the edge of our little city. Turn around or recenter.':'A building! Turn the handlebars and find the street.');lastCollision=ride.elapsed;}
  mapTimer+=delta;
  if(mapTimer>.13){updateHUD();drawMap();mapTimer=0;}
  $('handlebars').style.transform=`translateX(-50%) rotate(${ride.steering*-3}deg)`;
  world.render(ride,cameraMode,time/1000,reducedMotion);
  requestAnimationFrame(frame);
}

async function init() {
  try {
    const response=await fetch('./city.json');
    if(!response.ok)throw new Error('City data did not load');
    data=await response.json();
    const [minX,maxZ]=project([data.bbox[1],data.bbox[0]]),[maxX,minZ]=project([data.bbox[3],data.bbox[2]]);
    collision=createCollision(data.buildings,{minX:minX+35,maxX:maxX-35,minZ:minZ+35,maxZ:maxZ-35});
    world=await buildWorld(canvas,data,collision);
    controlsReady=true;chooseStart(selected,false);
    $('start').disabled=false;$('start-label').textContent='Let’s ride';
    $('load-note').textContent='Free to wander. Nothing to download.';
    window.addEventListener('resize',()=>world.resize());
    canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();setRunning(false);notify('The graphics took a break. Reload this page to ride again.');});
    requestAnimationFrame(frame);
  } catch(error) {
    console.error('Could not start Side Street:',error);
    $('start-label').textContent='Try loading again';$('start').disabled=false;
    $('load-note').textContent='The city couldn’t load. Try again in a browser with WebGL enabled.';
    $('start').addEventListener('click',()=>location.reload(),{once:true});
  }
}
init();
