import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ArenaEngine,
  ClientWorldState,
  EJECT_COST,
  MAX_CELLS,
  MIN_SPLIT_MASS,
  SKINS,
  START_MASS,
  VIRUS_FEED_MAX,
  VIRUS_MASS,
  massToRadius,
  massToSpeed,
  sanitizeName,
} from "./engine.mjs";
import {
  RoomNetwork,
  buildRoomUrl,
  generateRoomCode,
  normalizeRoomCode,
  parseRoomFromSearch,
  peerIdForRoom,
} from "./net.mjs";

function seededRandom(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test("mass scaling and name sanitization behave cleanly", () => {
  assert.ok(massToRadius(100) > massToRadius(24));
  assert.ok(massToSpeed(24) > massToSpeed(200));
  assert.ok(massToSpeed(10000) >= 95);
  assert.equal(sanitizeName("  Ashar\u0007  "), "Ashar");
  assert.equal(sanitizeName("   ", "Blob"), "Blob");
  assert.equal(sanitizeName("abcdefghijklmnopqrstuv").length, 16);

  const engine = new ArenaEngine({ botCount: 0, foodCount: 0, prismFoodCount: 0, virusCount: 0, random: seededRandom(7) });
  const p = engine.addPlayer({ id: "p1", name: "Guard", skin: "cyan" });
  engine.setInput("p1", 0.5, -0.25);
  engine.setInput("p1", Infinity, 0);
  engine.setInput("p1", NaN, 1);
  assert.equal(p.input.dx, 0.5);
  assert.equal(p.input.dy, -0.25);
});

test("eating food increases mass and respawns pellets", () => {
  const engine = new ArenaEngine({ botCount: 0, foodCount: 10, prismFoodCount: 2, virusCount: 0, random: seededRandom(1) });
  const player = engine.addPlayer({ id: "p1", name: "Ashar", skin: "cyan", startMass: START_MASS });
  const cell = player.cells[0];
  const initialFoodLen = engine.foods.length;

  // Place a regular pellet directly on top of the player
  engine.foods[0].x = cell.x;
  engine.foods[0].y = cell.y;
  const pelletMass = engine.foods[0].mass;

  const events = engine.step(0.016);
  assert.equal(engine.foods.length, initialFoodLen);
  assert.ok(player.cells[0].mass >= START_MASS + pelletMass - 0.01);
  assert.ok(events.some((e) => e.type === "eat-food" && e.ownerId === "p1"));
});

test("splitting halves mass, respects minimums, and merges back after cooldown", () => {
  const engine = new ArenaEngine({ botCount: 0, foodCount: 0, prismFoodCount: 0, virusCount: 0, random: seededRandom(2) });
  const p = engine.addPlayer({ id: "p1", name: "Split", skin: "coral", startMass: MIN_SPLIT_MASS - 1 });
  assert.equal(engine.splitPlayer("p1"), false);
  assert.equal(p.cells.length, 1);

  p.cells[0].mass = 80;
  engine.setInput("p1", 1, 0);
  assert.equal(engine.splitPlayer("p1"), true);
  assert.equal(p.cells.length, 2);
  assert.equal(p.cells[0].mass, 40);
  assert.equal(p.cells[1].mass, 40);
  assert.ok(p.cells[1].vx > 400);

  // Repeated splits never exceed MAX_CELLS
  for (let i = 0; i < 6; i++) {
    for (const c of p.cells) c.mass = 80;
    engine.splitPlayer("p1");
  }
  assert.equal(p.cells.length, MAX_CELLS);

  // Fast-forward past merge cooldown and bring two cells together
  p.cells = p.cells.slice(0, 2);
  p.cells[0].x = 1000;
  p.cells[0].y = 1000;
  p.cells[1].x = 1010;
  p.cells[1].y = 1000;
  p.cells[0].mergeAt = engine.time - 1;
  p.cells[1].mergeAt = engine.time - 1;
  engine.step(0.016);
  assert.equal(p.cells.length, 1);
  assert.ok(p.cells[0].mass >= 159);
});

test("ejecting mass deducts cost and feeding a virus shoots a new virus", () => {
  const engine = new ArenaEngine({ botCount: 0, foodCount: 0, prismFoodCount: 0, virusCount: 1, random: seededRandom(3) });
  const p = engine.addPlayer({ id: "p1", name: "Feeder", skin: "mint", startMass: 120 });
  engine.setInput("p1", 1, 0);

  const beforeMass = p.cells[0].mass;
  assert.equal(engine.ejectMass("p1"), true);
  assert.equal(p.cells[0].mass, beforeMass - EJECT_COST);
  assert.equal(engine.ejects.length, 1);

  // Feed the virus VIRUS_FEED_MAX times to trigger virus shoot
  const v = engine.viruses[0];
  v.x = 1500;
  v.y = 1500;
  engine.ejects.length = 0;
  for (let i = 0; i < VIRUS_FEED_MAX; i++) {
    engine.ejects.push({
      id: `ej_test_${i}`,
      ownerId: "p1",
      x: v.x,
      y: v.y,
      vx: 500,
      vy: 0,
      mass: 12,
      color: "#34D399",
      age: 0.1,
    });
  }
  engine.step(0.016);
  assert.equal(engine.viruses.length, 2);
  assert.ok(engine.viruses[1].vx > 400);
});

test("larger cells absorb smaller rivals and record kills and bot respawns", () => {
  const engine = new ArenaEngine({ botCount: 0, foodCount: 0, prismFoodCount: 0, virusCount: 0, random: seededRandom(4) });
  const big = engine.addPlayer({ id: "big", name: "Titan", skin: "violet", startMass: 160 });
  const small = engine.addPlayer({ id: "small", name: "Tiny", skin: "solar", isBot: true, startMass: 30 });

  big.cells[0].x = 1600;
  big.cells[0].y = 1600;
  small.cells[0].x = 1605;
  small.cells[0].y = 1600;

  const events = engine.step(0.016);
  assert.equal(small.alive, false);
  assert.equal(big.stats.kills, 1);
  assert.ok(big.cells[0].mass > 180);
  assert.ok(events.some((e) => e.type === "kill" && e.killer === "Titan" && e.victim === "Tiny"));
  assert.equal(engine.killFeed[0].killer, "Titan");
  assert.equal(engine.botRespawnQueue.length, 1);
});

test("large cells hitting a virus burst into multiple cells", () => {
  const engine = new ArenaEngine({ botCount: 0, foodCount: 0, prismFoodCount: 0, virusCount: 1, random: seededRandom(5) });
  const p = engine.addPlayer({ id: "big", name: "Giant", skin: "prism", startMass: VIRUS_MASS * 2 });
  const v = engine.viruses[0];
  p.cells[0].x = v.x;
  p.cells[0].y = v.y;

  const events = engine.step(0.016);
  assert.ok(p.cells.length > 1);
  assert.ok(events.some((e) => e.type === "virus-burst" && e.ownerId === "big"));
});

test("snapshots round-trip cleanly into ClientWorldState", () => {
  const engine = new ArenaEngine({ botCount: 5, foodCount: 20, prismFoodCount: 2, virusCount: 3, random: seededRandom(6) });
  engine.addPlayer({ id: "hero", name: "Ashar", skin: SKINS[0].id, startMass: 64 });
  engine.step(0.03);

  const snap = engine.serializeSnapshot();
  const client = new ClientWorldState();
  client.applySnapshot(snap);
  client.interpolate(0.016);

  assert.equal(client.players.get("hero")?.name, "Ashar");
  assert.equal(client.foods.length, 22);
  assert.equal(client.viruses.length, 3);
  assert.ok(client.getLeaderboard().length >= 5);

  // Older snapshots must not rewind state, while reset() clears time for a new room
  const staleSnap = { ...snap, t: snap.t - 0.02, f: [] };
  client.applySnapshot(staleSnap);
  assert.equal(client.foods.length, 22);
  client.reset();
  client.applySnapshot(staleSnap);
  assert.equal(client.foods.length, 0);
});

test("respawn restores a dead player and ignores steering after death", () => {
  const engine = new ArenaEngine({ botCount: 0, foodCount: 0, prismFoodCount: 0, virusCount: 0, random: seededRandom(12) });
  const player = engine.addPlayer({ id: "p1", name: "Ashar", skin: "cyan", startMass: 80 });
  engine.setInput("p1", 1, 0);
  player.alive = false;
  player.cells = [];
  engine.setInput("p1", 0, 1);
  assert.deepEqual(player.input, { dx: 1, dy: 0 });

  const revived = engine.respawnPlayer("p1", { name: "  Rematch  ", skin: "mint" });
  assert.equal(revived.alive, true);
  assert.equal(revived.name, "Rematch");
  assert.equal(revived.skin, "mint");
  assert.equal(revived.cells.length, 1);
  assert.equal(revived.cells[0].mass, START_MASS);
  assert.deepEqual(revived.input, { dx: 0, dy: 0 });
  assert.equal(revived.stats.kills, 0);
  engine.setInput("p1", 0, 1);
  assert.deepEqual(revived.input, { dx: 0, dy: 1 });
});

test("bestRank tracks players ranked below eighth", () => {
  const engine = new ArenaEngine({ botCount: 10, foodCount: 0, prismFoodCount: 0, virusCount: 0, random: seededRandom(11) });
  const tail = engine.addPlayer({ id: "tail", name: "Tail", skin: "cyan", startMass: 10 });
  engine.step(0.016);
  assert.ok(tail.stats.bestRank >= 9 && tail.stats.bestRank <= 11);
});

test("room code and shareable link helpers normalize and round-trip", () => {
  const code = generateRoomCode(seededRandom(9));
  assert.match(code, /^[A-Z2-9]{6}$/);
  assert.equal(normalizeRoomCode(" ab-12c "), "AB12C");
  assert.equal(normalizeRoomCode("a"), null);
  assert.equal(peerIdForRoom("k7m9p2"), "blob-arena-v1-K7M9P2");

  const url = buildRoomUrl("https://ai.asharfarooq.xyz/p/blob-arena/", "k7m9p2");
  assert.equal(url, "https://ai.asharfarooq.xyz/p/blob-arena/?room=K7M9P2");
  assert.equal(parseRoomFromSearch(new URL(url).search), "K7M9P2");
  assert.equal(parseRoomFromSearch(""), null);
});

async function waitFor(predicate, label, timeoutMs = 800) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`timed out waiting for ${label}`);
}

async function withRooms(run) {
  const rooms = [];
  const make = (callbacks = {}) => {
    const net = new RoomNetwork(callbacks);
    rooms.push(net);
    return net;
  };
  try {
    await run(make);
  } finally {
    for (const net of rooms) net.close();
  }
}

function roomCode() {
  return generateRoomCode();
}

test("same-browser guests join the host, receive snapshots, and send input", async () => {
  await withRooms(async (make) => {
    const joins = [];
    const inputs = [];
    const snaps = [];
    const code = roomCode();
    const host = make({
      onGuestJoin: (id, profile) => joins.push({ id, profile }),
      onGuestInput: (id, dx, dy) => inputs.push({ id, dx, dy }),
    });
    host.localId = "p_host01";
    host.hostRoom(code);

    const guest = make({ onSnapshot: (snap) => snaps.push(snap) });
    guest.localId = "p_guest01";
    guest.joinRoom(code, { name: "Guest", skin: "mint" });

    await waitFor(() => guest.status === "connected" && joins.length === 1, "guest welcome");
    assert.equal(guest.mode, "guest");
    assert.equal(guest._via, "bc");
    assert.equal(guest._hostId, "p_host01");
    assert.deepEqual(joins[0], { id: "bc_p_guest01", profile: { name: "Guest", skin: "mint" } });
    assert.equal(host.humanCount, 2);

    host.broadcastSnapshot({ t: 4, p: [] });
    await waitFor(() => snaps.length === 1, "guest snapshot");
    assert.deepEqual(snaps[0], { t: 4, p: [] });

    guest.sendToHost({ t: "in", dx: 0.25, dy: -0.5 });
    await waitFor(() => inputs.length === 1, "guest input");
    assert.deepEqual(inputs[0], { id: "bc_p_guest01", dx: 0.25, dy: -0.5 });
  });
});

test("invalid room codes leave the player in solo mode", () => {
  const net = new RoomNetwork();
  net.joinRoom("x");
  assert.equal(net.mode, "solo");
  assert.equal(net.status, "solo");
  net.close();
});

test("same-browser host election keeps the smaller peer id as host", async () => {
  await withRooms(async (make) => {
    const code = roomCode();
    const first = make();
    const second = make();
    first.localId = "p_aaaaaa";
    second.localId = "p_bbbbbb";
    first.hostRoom(code);
    second.hostRoom(code);

    await waitFor(() => second.mode === "guest" && second.status === "connected", "losing host demoted");
    assert.equal(first.mode, "host");
    assert.equal(second._hostId, "p_aaaaaa");
    assert.equal(second._via, "bc");
  });
});

test("guests rejoin a winning host and ignore snapshots from the previous host", async () => {
  await withRooms(async (make) => {
    const snaps = [];
    const welcomes = [];
    const code = roomCode();
    const original = make();
    original.localId = "p_zzzzzz";
    original.hostRoom(code);

    const guest = make({
      onWelcome: (msg) => welcomes.push(msg.from),
      onSnapshot: (snap) => snaps.push(snap),
    });
    guest.localId = "p_guest99";
    guest.joinRoom(code, { name: "Guest", skin: "cyan" });
    await waitFor(() => guest._hostId === "p_zzzzzz", "original host welcome");

    const winner = make();
    winner.localId = "p_aaaaaa";
    winner.hostRoom(code);
    await waitFor(() => guest._hostId === "p_aaaaaa" && welcomes.includes("p_aaaaaa"), "guest rejoined winning host");
    assert.equal(original.mode, "guest");
    assert.equal(winner.mode, "host");

    winner.broadcastSnapshot({ from: "winner" });
    original.broadcastSnapshot({ from: "loser" });
    await waitFor(() => snaps.length === 1, "winning host snapshot");
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.deepEqual(snaps, [{ from: "winner" }]);
  });
});

test("directed rejoin messages are ignored by the previous host", async () => {
  await withRooms(async (make) => {
    const joins = [];
    const code = roomCode();
    const previous = make({ onGuestJoin: (id) => joins.push(["previous", id]) });
    const winner = make({ onGuestJoin: (id) => joins.push(["winner", id]) });
    previous.localId = "p_oldold";
    winner.localId = "p_newnew";
    previous.hostRoom(code);
    winner.hostRoom(code);
    await waitFor(() => previous.mode === "guest" && winner.mode === "host", "election settled");
    joins.length = 0;

    const channel = new BroadcastChannel(peerIdForRoom(code));
    try {
      channel.postMessage({ t: "join", to: "p_newnew", from: "p_guestxx", name: "G", skin: "cyan" });
      await waitFor(() => joins.length === 1, "directed join delivered");
      await new Promise((resolve) => setTimeout(resolve, 30));
      assert.deepEqual(joins, [["winner", "bc_p_guestxx"]]);
      assert.equal(previous._guests.size, 0);
      assert.ok(winner._guests.has("bc_p_guestxx"));
    } finally {
      channel.close();
    }
  });
});

test("guests are told when the same-browser host leaves", async () => {
  await withRooms(async (make) => {
    const lost = [];
    const code = roomCode();
    const host = make();
    host.localId = "p_hostlv";
    host.hostRoom(code);

    const guest = make({ onHostLost: (room) => lost.push(room) });
    guest.localId = "p_guestlv";
    guest.joinRoom(code, { name: "Guest", skin: "cyan" });
    await waitFor(() => guest.status === "connected", "guest connected");

    host.close();
    await waitFor(() => lost.length === 1, "host-leave notice");
    assert.deepEqual(lost, [code]);
  });
});
