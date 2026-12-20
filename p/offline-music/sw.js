const shellCache = "offline-jukebox-shell-v2";
const audioCache = "offline-jukebox-audio-v1";
const shell = ["./", "./styles.css", "./app.js", "./tracks.json", "./icon.svg", "./manifest.json"];
const appUrl = (path) => new URL(path, self.registration.scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(shellCache);
    await cache.addAll(shell.map((file) => new Request(appUrl(file), { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("offline-jukebox-shell-") && key !== shellCache) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

async function audioResponse(request) {
  const cache = await caches.open(audioCache);
  const saved = await cache.match(request.url);
  if (!saved) return fetch(request);
  const range = request.headers.get("Range");
  if (!range) return saved;

  const bytes = await saved.arrayBuffer();
  const size = bytes.byteLength;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
  const from = match?.[1];
  const to = match?.[2];
  const start = from ? Number(from) : to ? Math.max(0, size - Number(to)) : size;
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  if (start >= size || end < start) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  return new Response(bytes.slice(start, end + 1), {
    status: 206,
    headers: {
      "Accept-Ranges": "bytes",
      "Content-Type": saved.headers.get("Content-Type") || "audio/mpeg",
      "Content-Length": end - start + 1,
      "Content-Range": `bytes ${start}-${end}/${size}`,
    },
  });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  const url = new URL(request.url);
  if (url.href.startsWith(appUrl("./audio/"))) {
    event.respondWith(audioResponse(request));
  } else if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => (await caches.open(shellCache)).match(appUrl("./"))));
  } else if (shell.some((file) => appUrl(file) === url.href)) {
    event.respondWith((async () => (await (await caches.open(shellCache)).match(request)) ?? fetch(request))());
  }
});

async function offlineLibrary(action, port) {
  let count = 0;
  let total = 0;
  try {
    const manifest = await (await caches.open(shellCache)).match(appUrl("./tracks.json"));
    const files = (await manifest.json()).map(({ file }) => appUrl(file));
    total = files.length;
    const cache = await caches.open(audioCache);
    const saved = new Set((await cache.keys()).map(({ url }) => url));
    const missing = files.filter((file) => !saved.has(file));
    count = files.length - missing.length;
    if (action === "save") {
      port.postMessage({ count, total });
      for (const file of missing) {
        const response = await fetch(file);
        if (response.status !== 200) throw new Error("Audio download failed");
        await cache.put(file, response);
        port.postMessage({ count: ++count, total });
      }
    }
    port.postMessage({ count, total, done: true });
  } catch {
    port.postMessage({ count, total, done: true, error: true });
  } finally {
    port.close();
  }
}

self.addEventListener("message", (event) => {
  const [port] = event.ports;
  if (port && ["status", "save"].includes(event.data)) event.waitUntil(offlineLibrary(event.data, port));
});
