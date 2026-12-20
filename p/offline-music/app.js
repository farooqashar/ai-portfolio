const $ = (id) => document.getElementById(id);
const audio = $("audio");
const libraryButtons = [...document.querySelectorAll("[data-library]")];
const artwork = ["#37553b", "#60462a", "#364960", "#623c49", "#4e4a69", "#2b554e"];
const storageKey = "offline-jukebox-likes";
const time = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
let tracks = [];
let current = null;
let visible = [];
let library = "all";
let likes = new Set();
let savedLikes;
let worker;

function refreshLikes() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === savedLikes) return;
    const ids = JSON.parse(saved);
    likes = new Set(Array.isArray(ids) ? ids : []);
    savedLikes = saved;
  } catch {}
}

refreshLikes();

function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function trackRow(track) {
  const row = make("li", "track");
  row.dataset.track = track.id;
  const button = make("button", "track-select");
  button.type = "button";
  if (track === current) {
    button.setAttribute("aria-current", "true");
    row.classList.add("current");
  }
  const art = make("span", "art", "♫");
  art.style.setProperty("--art", track.color);
  art.setAttribute("aria-hidden", "true");
  const copy = make("span", "track-copy");
  copy.append(make("strong", "", track.title), make("small", "", `${track.artist} · ${track.year} · ${track.genre}`));
  button.append(art, copy);
  button.addEventListener("click", () => {
    if (track === current) toggle();
    else start(track);
  });
  const like = make("button", "like");
  like.type = "button";
  like.setAttribute("aria-label", `Like ${track.title}`);
  function markLike() {
    const liked = likes.has(track.id);
    like.setAttribute("aria-pressed", liked);
    like.textContent = liked ? "♥" : "♡";
  }
  markLike();
  like.addEventListener("click", () => {
    refreshLikes();
    if (likes.has(track.id)) likes.delete(track.id);
    else likes.add(track.id);
    try {
      const saved = JSON.stringify([...likes]);
      localStorage.setItem(storageKey, saved);
      savedLikes = saved;
    } catch {}
    if (library === "liked") {
      const index = visible.indexOf(track);
      render();
      ($("tracks").children[Math.min(index, visible.length - 1)]?.querySelector(".like") ?? libraryButtons[1]).focus();
    } else {
      markLike();
    }
  });
  row.append(button, make("span", "track-time", time(track.duration)), like);
  return row;
}

function render() {
  const query = $("search").value.trim().toLowerCase();
  const genre = $("genre").value;
  visible = tracks.filter((track) => (
    (library === "all" || likes.has(track.id)) &&
    (!genre || track.genre === genre) &&
    `${track.title} ${track.artist} ${track.genre} ${track.year}`.toLowerCase().includes(query)
  ));
  const key = $("sort").value;
  if (key === "year") visible.sort((a, b) => a.year - b.year);
  else if (key === "title" || key === "artist") visible.sort((a, b) => a[key].localeCompare(b[key]));
  $("tracks").replaceChildren(...visible.map(trackRow));
  $("results").textContent = visible.length
    ? `${visible.length} ${visible.length === 1 ? "track" : "tracks"}`
    : library === "liked" && !likes.size ? "Tap a heart to add a song here." : "No matching tracks.";
}

function showError(message = "") {
  $("playback-status").hidden = !message;
  $("playback-status").textContent = message;
}

function play() {
  if (!current) return;
  showError();
  if (audio.error || audio.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) audio.load();
  audio.play().catch((error) => {
    if (error.name !== "AbortError") showError("Can’t play this track. If it isn’t saved offline, reconnect and try again.");
  });
}

function start(track) {
  if (!track) return;
  current = track;
  audio.src = track.file;
  $("now-title").textContent = track.title;
  $("now-artist").textContent = track.artist;
  $("now-art").style.setProperty("--art", track.color);
  $("details").disabled = false;
  $("seek").disabled = true;
  $("elapsed").textContent = "0:00";
  $("duration").textContent = time(track.duration);
  $("seek").value = "0";
  for (const row of $("tracks").children) {
    const active = row.dataset.track === track.id;
    row.classList.toggle("current", active);
    if (active) row.firstElementChild.setAttribute("aria-current", "true");
    else row.firstElementChild.removeAttribute("aria-current");
  }
  if ($("track-details").open) updateDetails();
  if ("mediaSession" in navigator && "MediaMetadata" in window) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist, album: "Offline Jukebox" });
  }
  play();
}

function toggle() {
  if (!current) start(visible[0]);
  else if (audio.paused) play();
  else audio.pause();
}

function move(direction, ended = false) {
  const list = visible.length ? visible : tracks;
  if (!list.length) return;
  const index = list.indexOf(current);
  if (direction < 0 && audio.currentTime > 3) {
    audio.currentTime = 0;
    return;
  }
  if (direction > 0 && $("shuffle").getAttribute("aria-pressed") === "true" && list.length > 1) {
    const choices = list.filter((track) => track !== current);
    start(choices[Math.floor(Math.random() * choices.length)]);
  } else if (index < 0) {
    start(direction < 0 ? list.at(-1) : list[0]);
  } else if (!ended || index < list.length - 1) {
    start(list[(index + direction + list.length) % list.length]);
  }
}

function playbackState() {
  const paused = audio.paused || audio.ended;
  $("play").textContent = paused ? "▶" : "⏸";
  $("play").setAttribute("aria-label", paused ? "Play" : "Pause");
  if ("mediaSession" in navigator) navigator.mediaSession.playbackState = paused ? "paused" : "playing";
}

function updatePosition() {
  if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
  $("seek").disabled = false;
  $("seek").max = audio.duration;
  $("seek").value = audio.currentTime;
  $("elapsed").textContent = time(audio.currentTime);
  $("duration").textContent = time(audio.duration);
  navigator.mediaSession?.setPositionState?.({
    duration: audio.duration,
    playbackRate: audio.playbackRate,
    position: Math.min(audio.currentTime, audio.duration),
  });
}

function updateDetails() {
  $("detail-title").textContent = current.title;
  $("detail-meta").textContent = `${current.artist} · ${current.year} · ${current.genre}`;
  $("detail-heading").textContent = current.lyrics ? (current.lyricsLabel || "Lyrics") : "Recording notes";
  $("detail-words").textContent = current.lyrics || current.notes;
  $("detail-source").href = current.source;
  $("lyrics-credit").hidden = !current.lyricsSource;
  if (current.lyricsSource) $("lyrics-source").href = current.lyricsSource;
}

function togglePressed(button) {
  const enabled = button.getAttribute("aria-pressed") !== "true";
  button.setAttribute("aria-pressed", enabled);
  return enabled;
}

function offlineCommand(action) {
  const status = $("offline-status");
  const save = $("save");
  save.disabled = true;
  if (action === "save") status.textContent = "Starting download…";
  const channel = new MessageChannel();
  channel.port1.onmessage = ({ data: { count, total, done, error } }) => {
    if (total) {
      $("cache-progress").max = total;
      $("cache-progress").value = count;
    }
    const ready = total > 0 && count === total && !error;
    const countLabel = `${count} / ${total} cached`;
    status.textContent = error
      ? total ? `${countLabel}. Download stopped; try again when connected and storage is available.` : "Offline storage is unavailable."
      : ready ? `Ready offline · ${countLabel}` : countLabel;
    if (done) {
      channel.port1.close();
      save.disabled = ready || !total;
      save.textContent = ready ? "Saved for Offline" : "Save All for Offline";
    }
  };
  worker.postMessage(action, [channel.port2]);
}

async function setupOffline() {
  try {
    const registration = await navigator.serviceWorker.register("./sw.js");
    if (!registration.active) {
      const installing = registration.installing ?? registration.waiting;
      if (!installing) throw new Error("Offline worker unavailable");
      await new Promise((resolve, reject) => {
        function ready() {
          if (installing.state === "activated") resolve();
          if (installing.state === "redundant") reject(new Error("Offline installation failed"));
        }
        installing.addEventListener("statechange", ready);
        ready();
      });
    }
    worker = registration.active;
    offlineCommand("status");
  } catch {
    $("offline-status").textContent = "Offline saving is unavailable in this browser or on this connection.";
  }
}

function bind() {
  for (const button of libraryButtons) {
    button.addEventListener("click", () => {
      library = button.dataset.library;
      for (const other of libraryButtons) other.setAttribute("aria-pressed", other === button);
      $("library-title").textContent = button.textContent;
      render();
    });
  }
  $("search").addEventListener("input", render);
  $("genre").addEventListener("change", render);
  $("sort").addEventListener("change", render);
  $("play").addEventListener("click", toggle);
  $("prev").addEventListener("click", () => move(-1));
  $("next").addEventListener("click", () => move(1));
  $("shuffle").addEventListener("click", () => togglePressed($("shuffle")));
  $("repeat").addEventListener("click", () => { audio.loop = togglePressed($("repeat")); });
  $("volume").addEventListener("input", () => { audio.volume = Number($("volume").value); });
  $("seek").addEventListener("input", () => { audio.currentTime = Number($("seek").value); });
  $("details").addEventListener("click", () => { updateDetails(); $("track-details").showModal(); });
  $("save").addEventListener("click", () => offlineCommand("save"));
  for (const event of ["play", "pause", "ended"]) audio.addEventListener(event, playbackState);
  for (const event of ["timeupdate", "durationchange"]) audio.addEventListener(event, updatePosition);
  audio.addEventListener("ended", () => move(1, true));
  audio.addEventListener("error", () => showError("Can’t load this track. If it isn’t saved offline, reconnect and try again."));
  if ("mediaSession" in navigator) {
    const actions = {
      play, pause: () => audio.pause(), previoustrack: () => move(-1), nexttrack: () => move(1),
      seekto: ({ seekTime }) => { if (Number.isFinite(audio.duration)) audio.currentTime = seekTime; },
    };
    for (const [action, handler] of Object.entries(actions)) {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch {}
    }
  }
}

try {
  const response = await fetch("./tracks.json");
  if (!response.ok) throw new Error("Track list unavailable");
  tracks = await response.json();
  const genres = [...new Set(tracks.map(({ genre }) => genre))].sort();
  for (const [i, genre] of genres.entries()) {
    $("genre").add(new Option(genre, genre));
    for (const track of tracks) if (track.genre === genre) track.color = artwork[i % artwork.length];
  }
  bind();
  render();
  setupOffline();
} catch {
  $("results").textContent = "Couldn’t load the collection. Reconnect and reload to try again.";
  $("offline-status").textContent = "The collection couldn’t be loaded.";
}
