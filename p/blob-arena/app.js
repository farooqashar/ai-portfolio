import {
  ArenaEngine,
  ClientWorldState,
  SKINS,
  getSkin,
  sanitizeName,
} from "./engine.mjs";
import {
  RoomNetwork,
  buildRoomUrl,
  generateRoomCode,
  normalizeRoomCode,
  parseRoomFromSearch,
} from "./net.mjs";
import { ArenaRenderer, drawSkinPreview } from "./renderer.mjs";
import { SoundEngine } from "./audio.mjs";

const STORAGE_KEY = "blob-arena-prefs-v1";

function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

function savePrefs(patch) {
  try {
    const cur = loadPrefs();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...cur, ...patch }));
  } catch {
    // ignore storage failures
  }
}

const prefs = loadPrefs();
const initialRoom = parseRoomFromSearch(window.location.search);

// DOM elements
const canvas = document.getElementById("arena");
const minimapCanvas = document.getElementById("minimap");
const previewCanvas = document.getElementById("skin-preview");
const lobbyEl = document.getElementById("lobby");
const hudEl = document.getElementById("hud");
const gameoverEl = document.getElementById("gameover");
const toastEl = document.getElementById("toast");

const nameInput = document.getElementById("player-name");
const skinPicker = document.getElementById("skin-picker");
const playBtn = document.getElementById("play-btn");
const hostRoomBtn = document.getElementById("host-room-btn");
const joinForm = document.getElementById("join-form");
const roomCodeInput = document.getElementById("room-code-input");
const inviteBanner = document.getElementById("invite-banner");
const inviteRoomCode = document.getElementById("invite-room-code");

const statusDot = document.getElementById("status-dot");
const roomLabel = document.getElementById("room-label");
const copyLinkBtn = document.getElementById("copy-link-btn");
const createRoomHudBtn = document.getElementById("create-room-hud-btn");
const killFeedEl = document.getElementById("kill-feed");
const lbList = document.getElementById("lb-list");
const playerCountEl = document.getElementById("player-count");
const statMass = document.getElementById("stat-mass");
const statRank = document.getElementById("stat-rank");
const statKills = document.getElementById("stat-kills");

const themeBtn = document.getElementById("theme-btn");
const lobbyThemeBtn = document.getElementById("lobby-theme-btn");
const soundBtn = document.getElementById("sound-btn");
const menuBtn = document.getElementById("menu-btn");
const touchSplitBtn = document.getElementById("touch-split");
const touchEjectBtn = document.getElementById("touch-eject");

const gameoverTitle = document.getElementById("gameover-title");
const sumPeak = document.getElementById("sum-peak");
const sumRank = document.getElementById("sum-rank");
const sumTime = document.getElementById("sum-time");
const sumKills = document.getElementById("sum-kills");
const respawnBtn = document.getElementById("respawn-btn");
const spectateBtn = document.getElementById("spectate-btn");
const backLobbyBtn = document.getElementById("back-lobby-btn");

// Core instances
const engine = new ArenaEngine({ botCount: 14 });
const guestWorld = new ClientWorldState();
const renderer = new ArenaRenderer(canvas, minimapCanvas);
const sound = new SoundEngine();

let selectedSkin = prefs.skin && SKINS.some((s) => s.id === prefs.skin) ? prefs.skin : SKINS[1].id;
let theme = prefs.theme === "light" ? "light" : "dark";
let localPlayerId = "local";
let screen = "lobby"; // lobby | playing | gameover | spectating
let pointerDx = 0;
let pointerDy = 0;
let pointerActive = false;
let lastSnapAt = 0;
let lastInputAt = 0;
let lastHudAt = 0;
let toastTimer = null;
let deathShown = false;
let localSpawnAt = 0;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2400);
}

const ICON_SUN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>';
const ICON_MOON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
const ICON_SOUND_ON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
const ICON_SOUND_OFF = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
const ICON_CROWN = '<svg width="12" height="12" viewBox="0 0 24 24" fill="#FACC15"><path d="M2 18h20l-2-11-5 4-3-6-3 6-5-4-2 11z"/></svg>';

function applyTheme(next) {
  theme = next === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  renderer.setTheme(theme);
  const icon = theme === "dark" ? ICON_SUN : ICON_MOON;
  themeBtn.innerHTML = icon;
  lobbyThemeBtn.innerHTML = icon;
  savePrefs({ theme });
}

applyTheme(theme);
nameInput.value = prefs.name || "";
sound.setMuted(Boolean(prefs.muted));
soundBtn.innerHTML = sound.muted ? ICON_SOUND_OFF : ICON_SOUND_ON;

if (initialRoom) {
  inviteBanner.hidden = false;
  inviteRoomCode.textContent = initialRoom;
  roomCodeInput.value = initialRoom;
  playBtn.textContent = `Join Room ${initialRoom}`;
}

// Build skin picker swatches
SKINS.forEach((skin) => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "skin-swatch";
  btn.title = skin.name;
  btn.setAttribute("role", "radio");
  btn.setAttribute("aria-label", skin.name);
  btn.setAttribute("aria-checked", String(skin.id === selectedSkin));
  btn.style.background = skin.iridescent
    ? "conic-gradient(from 0deg, #67E8F9, #C084FC, #F472B6, #FDE047, #67E8F9)"
    : `radial-gradient(circle at 30% 30%, ${skin.rim}, ${skin.core} 45%, ${skin.edge})`;
  btn.addEventListener("click", () => {
    selectedSkin = skin.id;
    savePrefs({ skin: selectedSkin });
    skinPicker.querySelectorAll(".skin-swatch").forEach((el) => el.setAttribute("aria-checked", "false"));
    btn.setAttribute("aria-checked", "true");
  });
  skinPicker.appendChild(btn);
});

function getProfile() {
  const name = sanitizeName(nameInput.value, "Player");
  savePrefs({ name });
  return { name, skin: selectedSkin };
}

function updateUrlRoom(code) {
  try {
    const nextUrl = buildRoomUrl(window.location.href, code);
    window.history.replaceState(null, "", nextUrl);
  } catch {
    // ignore history errors
  }
}

async function copyRoomInvite(code) {
  const url = buildRoomUrl(window.location.href, code);
  try {
    await navigator.clipboard.writeText(url);
    showToast(`Copied invite link for room ${code}`);
  } catch {
    showToast(`Share room code: ${code}`);
  }
}

// Multiplayer network manager
const net = new RoomNetwork({
  onStatus({ mode, status, roomCode, humanCount }) {
    statusDot.classList.toggle("connecting", status === "connecting");
    if (mode === "solo") {
      roomLabel.textContent = "Solo · Bots";
      copyLinkBtn.hidden = true;
      createRoomHudBtn.hidden = false;
    } else if (mode === "host") {
      roomLabel.textContent = `Room ${roomCode} · ${humanCount} ${humanCount === 1 ? "player" : "players"}`;
      copyLinkBtn.hidden = false;
      createRoomHudBtn.hidden = true;
    } else if (mode === "guest") {
      roomLabel.textContent =
        status === "connected"
          ? `Room ${roomCode} · Live`
          : `Joining ${roomCode}...`;
      copyLinkBtn.hidden = false;
      createRoomHudBtn.hidden = true;
    }
  },
  onWelcome(msg) {
    guestWorld.reset();
    localPlayerId = msg.playerId;
    deathShown = false;
    localSpawnAt = performance.now();
    if (screen === "gameover") enterScreen("playing");
    showToast(`Joined room ${msg.roomCode}!`);
  },
  onSnapshot(snap) {
    guestWorld.applySnapshot(snap);
  },
  onEvents(events) {
    renderer.consumeEvents(events, localPlayerId);
    for (const ev of events) {
      if (ev.type === "eat-cell" && ev.ownerId === localPlayerId) sound.playEatCell();
      if (ev.type === "virus-burst" && ev.ownerId === localPlayerId) sound.playVirusBurst();
    }
  },
  onGuestJoin(guestId, profile) {
    engine.addPlayer({ id: guestId, name: profile.name, skin: profile.skin, isBot: false });
    engine.syncBots();
    net.broadcastSnapshot(engine.serializeSnapshot());
    showToast(`${sanitizeName(profile.name, "Friend")} joined the arena!`);
  },
  onGuestInput(guestId, dx, dy) {
    engine.setInput(guestId, dx, dy);
  },
  onGuestAction(guestId, msg) {
    if (msg.t === "split") engine.splitPlayer(guestId);
    else if (msg.t === "eject") engine.ejectMass(guestId);
    else if (msg.t === "respawn") {
      const existing = engine.players.get(guestId);
      if (!existing || !existing.alive) {
        engine.respawnPlayer(guestId, { name: msg.name, skin: msg.skin });
      }
    }
  },
  onGuestLeave(guestId) {
    const p = engine.players.get(guestId);
    if (p) showToast(`${p.name} left the room`);
    engine.removePlayer(guestId);
    engine.syncBots();
  },
  onPromoteToHost(code) {
    // No active host found for this room code -> become the room host seamlessly!
    const profile = getProfile();
    clearRemotePlayers();
    localPlayerId = "local";
    engine.respawnPlayer(localPlayerId, profile);
    engine.syncBots();
    net.hostRoom(code, profile);
    updateUrlRoom(code);
    deathShown = false;
    localSpawnAt = performance.now();
    if (screen !== "lobby") enterScreen("playing");
    showToast(`Opened room ${code} — share the link to invite friends`);
  },
  onHostLost(code) {
    showToast("Host left — you are now hosting this room!");
    const profile = getProfile();
    clearRemotePlayers();
    localPlayerId = "local";
    engine.respawnPlayer(localPlayerId, profile);
    engine.syncBots();
    net.hostRoom(code, profile);
    deathShown = false;
    localSpawnAt = performance.now();
    if (screen === "gameover" || screen === "spectating") enterScreen("playing");
  },
});

function clearRemotePlayers() {
  for (const [id, p] of Array.from(engine.players.entries())) {
    if (id !== "local" && !p.isBot) {
      engine.removePlayer(id);
    }
  }
}

function enterScreen(next) {
  screen = next;
  lobbyEl.hidden = next !== "lobby";
  gameoverEl.hidden = next !== "gameover";
  hudEl.hidden = next === "lobby";
}

function startSoloOrInvited() {
  sound.unlock();
  const profile = getProfile();
  const code = normalizeRoomCode(roomCodeInput.value) || initialRoom;
  if (code) {
    startJoinRoom(code, profile);
    return;
  }
  net.close();
  updateUrlRoom(null);
  clearRemotePlayers();
  pendingBroadcastEvents = [];
  localPlayerId = "local";
  engine.respawnPlayer(localPlayerId, profile);
  engine.syncBots();
  deathShown = false;
  localSpawnAt = performance.now();
  enterScreen("playing");
}

function startHostRoom(existingCode = null) {
  sound.unlock();
  const profile = getProfile();
  const code = normalizeRoomCode(existingCode) || generateRoomCode();
  clearRemotePlayers();
  pendingBroadcastEvents = [];
  localPlayerId = "local";
  engine.respawnPlayer(localPlayerId, profile);
  engine.syncBots();
  net.hostRoom(code, profile);
  updateUrlRoom(code);
  deathShown = false;
  localSpawnAt = performance.now();
  enterScreen("playing");
  copyRoomInvite(code);
}

function startJoinRoom(code, profile = getProfile()) {
  sound.unlock();
  const norm = normalizeRoomCode(code);
  if (!norm) {
    showToast("Enter a valid room code (3–12 letters/numbers)");
    return;
  }
  updateUrlRoom(norm);
  guestWorld.reset();
  localPlayerId = null;
  deathShown = false;
  localSpawnAt = performance.now();
  net.joinRoom(norm, profile);
  enterScreen("playing");
}

function triggerSplit() {
  if (screen !== "playing") return;
  sound.unlock();
  if (net.mode === "guest") {
    net.sendToHost({ t: "split" });
    sound.playSplit();
  } else {
    if (engine.splitPlayer(localPlayerId)) sound.playSplit();
  }
}

function triggerEject() {
  if (screen !== "playing") return;
  sound.unlock();
  if (net.mode === "guest") {
    net.sendToHost({ t: "eject" });
    sound.playEject();
  } else {
    if (engine.ejectMass(localPlayerId)) sound.playEject();
  }
}

function triggerRespawn() {
  sound.unlock();
  const profile = getProfile();
  deathShown = false;
  localSpawnAt = performance.now();
  if (net.mode === "guest") {
    net.sendToHost({ t: "respawn", name: profile.name, skin: profile.skin });
  } else {
    engine.respawnPlayer(localPlayerId, profile);
  }
  enterScreen("playing");
}

// Button & form listeners
playBtn.addEventListener("click", startSoloOrInvited);
hostRoomBtn.addEventListener("click", () => startHostRoom());
createRoomHudBtn.addEventListener("click", () => {
  const code = generateRoomCode();
  net.hostRoom(code);
  updateUrlRoom(code);
  copyRoomInvite(code);
});
copyLinkBtn.addEventListener("click", () => {
  if (net.roomCode) copyRoomInvite(net.roomCode);
});
joinForm.addEventListener("submit", (e) => {
  e.preventDefault();
  startJoinRoom(roomCodeInput.value);
});
nameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") startSoloOrInvited();
});

themeBtn.addEventListener("click", () => applyTheme(theme === "dark" ? "light" : "dark"));
lobbyThemeBtn.addEventListener("click", () => applyTheme(theme === "dark" ? "light" : "dark"));
soundBtn.addEventListener("click", () => {
  sound.setMuted(!sound.muted);
  soundBtn.innerHTML = sound.muted ? ICON_SOUND_OFF : ICON_SOUND_ON;
  savePrefs({ muted: sound.muted });
  if (!sound.muted) sound.unlock();
});
menuBtn.addEventListener("click", () => enterScreen("lobby"));
respawnBtn.addEventListener("click", triggerRespawn);
spectateBtn.addEventListener("click", () => enterScreen("spectating"));
backLobbyBtn.addEventListener("click", () => enterScreen("lobby"));
touchSplitBtn.addEventListener("click", triggerSplit);
touchEjectBtn.addEventListener("click", triggerEject);
hud.addEventListener("click", (e) => {
  if (e.detail > 0 && document.activeElement?.closest?.("#hud button")) {
    document.activeElement.blur();
  }
});

// Pointer & keyboard steering
function updatePointer(clientX, clientY) {
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight / 2;
  const dx = clientX - cx;
  const dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  const deadZone = 14;
  if (dist < deadZone) {
    pointerDx = 0;
    pointerDy = 0;
  } else {
    const scale = Math.min(1, (dist - deadZone) / 140);
    pointerDx = (dx / dist) * scale;
    pointerDy = (dy / dist) * scale;
  }
  pointerActive = true;
}

window.addEventListener("mousemove", (e) => updatePointer(e.clientX, e.clientY));
canvas.addEventListener("touchstart", (e) => {
  if (e.touches[0]) updatePointer(e.touches[0].clientX, e.touches[0].clientY);
}, { passive: true });
canvas.addEventListener("touchmove", (e) => {
  if (e.touches[0]) updatePointer(e.touches[0].clientX, e.touches[0].clientY);
}, { passive: true });

window.addEventListener("keydown", (e) => {
  if (e.target && e.target.closest?.("input, textarea, select")) return;
  if (e.code === "Space") {
    if (screen !== "playing" || e.target?.closest?.("button, a")) return;
    e.preventDefault();
    triggerSplit();
  } else if (e.key === "w" || e.key === "W") {
    if (screen !== "playing") return;
    e.preventDefault();
    triggerEject();
  } else if (e.key === "Enter" && screen === "gameover") {
    if (e.target?.closest?.("button, a")) return;
    e.preventDefault();
    triggerRespawn();
  } else if (e.key === "Escape" && screen === "playing") {
    enterScreen("lobby");
  }
});

window.addEventListener("resize", () => renderer.resize());

function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

function updateHud(world) {
  const fullLb = world.getLeaderboard(100);
  const lb = fullLb.slice(0, 8);
  playerCountEl.textContent = String(fullLb.length);

  const myIndex = fullLb.findIndex((e) => e.id === localPlayerId);
  const myRank = myIndex >= 0 ? `#${myIndex + 1}` : "—";

  lbList.innerHTML = "";
  lb.forEach((entry, idx) => {
    const isMe = entry.id === localPlayerId;
    const li = document.createElement("li");
    li.className = `lb-item${isMe ? " me" : ""}`;
    const skin = getSkin(entry.skin);
    li.innerHTML =
      `<span class="lb-left">` +
      `<span class="lb-rank">${idx === 0 ? ICON_CROWN : idx + 1}</span>` +
      `<span class="lb-dot" style="background:${skin.core}"></span>` +
      `<span class="lb-name"></span>` +
      `</span>` +
      `<span class="lb-mass">${entry.mass}</span>`;
    li.querySelector(".lb-name").textContent = entry.name;
    lbList.appendChild(li);
  });

  const me = world.players.get(localPlayerId);
  if (me && me.alive) {
    let mass = 0;
    for (const c of me.cells) mass += c.mass;
    statMass.textContent = String(Math.round(mass));
    statRank.textContent = myRank;
    statKills.textContent = String(me.stats?.kills || 0);
  }

  // Kill feed
  killFeedEl.innerHTML = "";
  const recent = (world.killFeed || []).slice(0, 3);
  for (const item of recent) {
    const li = document.createElement("li");
    const killerEl = document.createElement("strong");
    killerEl.textContent = item.killer;
    const victimEl = document.createElement("strong");
    victimEl.textContent = item.victim;
    li.append(killerEl, " absorbed ", victimEl);
    killFeedEl.appendChild(li);
  }
}

function showGameOver(me) {
  deathShown = true;
  const elapsed = (performance.now() - localSpawnAt) / 1000;
  gameoverTitle.textContent = me.stats?.killerName
    ? `Absorbed by ${me.stats.killerName}`
    : "You were absorbed";
  sumPeak.textContent = String(Math.round(me.stats?.peakMass || 24));
  sumRank.textContent = me.stats?.bestRank && me.stats.bestRank < 99 ? `#${me.stats.bestRank}` : "—";
  sumTime.textContent = formatDuration(elapsed);
  sumKills.textContent = String(me.stats?.kills || 0);
  enterScreen("gameover");
}

// Main 60fps loop
let lastFrame = performance.now();
let pendingBroadcastEvents = [];

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now;
  const nowSec = now / 1000;

  const isGuest = net.mode === "guest";
  const activeWorld = isGuest ? guestWorld : engine;

  if (!isGuest) {
    if (screen === "playing" && pointerActive) {
      engine.setInput(localPlayerId, pointerDx, pointerDy);
    }
    const events = engine.step(dt);
    renderer.consumeEvents(events, localPlayerId);

    for (const ev of events) {
      if (ev.ownerId === localPlayerId) {
        if (ev.type === "eat-food") sound.playEatFood(ev.prism);
        else if (ev.type === "eat-cell") sound.playEatCell();
        else if (ev.type === "virus-burst") sound.playVirusBurst();
      }
    }

    // Broadcast snapshots & accumulated events to connected room guests at 20Hz
    if (net.mode === "host") {
      if (events.length) pendingBroadcastEvents.push(...events);
      if (now - lastSnapAt >= 50) {
        lastSnapAt = now;
        net.broadcastSnapshot(engine.serializeSnapshot());
        if (pendingBroadcastEvents.length) {
          net.broadcastEvents(pendingBroadcastEvents);
          pendingBroadcastEvents = [];
        }
      }
    }
  } else {
    guestWorld.interpolate(dt);
    if (screen === "playing" && now - lastInputAt >= 33) {
      lastInputAt = now;
      net.sendToHost({ t: "in", dx: pointerDx, dy: pointerDy });
    }
  }

  // Check if local player died
  if (screen === "playing" && !deathShown) {
    const me = activeWorld.players.get(localPlayerId);
    if (me && !me.alive && now - localSpawnAt > 800) {
      showGameOver(me);
    }
  }

  const focusPlayer = screen === "playing" ? activeWorld.players.get(localPlayerId) : null;
  renderer.updateCamera(activeWorld, focusPlayer, dt);
  renderer.updateEffects(dt);
  renderer.render(activeWorld, screen === "playing" ? localPlayerId : null, nowSec);

  if (screen === "lobby") {
    drawSkinPreview(previewCanvas, selectedSkin, nowSec);
  } else if (now - lastHudAt >= 120) {
    lastHudAt = now;
    updateHud(activeWorld);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// Keep host simulation & snapshots ticking at real-time speed when the host tab is backgrounded
setInterval(() => {
  if (net.mode !== "host") return;
  const now = performance.now();
  const elapsedMs = now - lastFrame;
  if (elapsedMs < 80) return;
  lastFrame = now;
  let remaining = Math.min(0.5, elapsedMs / 1000);
  while (remaining > 0.001) {
    const stepDt = Math.min(0.05, remaining);
    remaining -= stepDt;
    const ev = engine.step(stepDt);
    if (ev.length) pendingBroadcastEvents.push(...ev);
  }
  lastSnapAt = now;
  net.broadcastSnapshot(engine.serializeSnapshot());
  if (pendingBroadcastEvents.length) {
    net.broadcastEvents(pendingBroadcastEvents);
    pendingBroadcastEvents = [];
  }
}, 50);
