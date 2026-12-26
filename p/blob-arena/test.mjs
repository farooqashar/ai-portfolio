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
