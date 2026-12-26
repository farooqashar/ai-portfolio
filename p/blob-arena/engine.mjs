export const WORLD_SIZE = 3200;
export const START_MASS = 24;
export const MIN_SPLIT_MASS = 36;
export const MIN_EJECT_MASS = 32;
export const EJECT_COST = 14;
export const EJECT_VALUE = 12;
export const MAX_CELLS = 16;
export const VIRUS_MASS = 100;
export const VIRUS_COUNT = 12;
export const VIRUS_FEED_MAX = 7;
export const FOOD_COUNT = 340;
export const PRISM_FOOD_COUNT = 14;
export const EAT_MASS_RATIO = 1.15;
export const EAT_OVERLAP_RATIO = 0.55;
export const PASSIVE_DECAY_MIN_MASS = 160;

export const SKINS = [
  { id: "coral", name: "Coral", core: "#FF6B8B", edge: "#E11D48", glow: "rgba(255, 107, 139, 0.45)", rim: "#FECDD3" },
  { id: "cyan", name: "Cyan", core: "#38F2E6", edge: "#0284C7", glow: "rgba(56, 242, 230, 0.45)", rim: "#BAE6FD" },
  { id: "violet", name: "Violet", core: "#C084FC", edge: "#6D28D9", glow: "rgba(192, 132, 252, 0.45)", rim: "#E9D5FF" },
  { id: "solar", name: "Solar", core: "#FFD166", edge: "#EA580C", glow: "rgba(255, 209, 102, 0.45)", rim: "#FEF08A" },
  { id: "mint", name: "Mint", core: "#34D399", edge: "#047857", glow: "rgba(52, 211, 153, 0.45)", rim: "#A7F3D0" },
  { id: "nebula", name: "Nebula", core: "#F472B6", edge: "#4F46E5", glow: "rgba(244, 114, 182, 0.45)", rim: "#FBCFE8" },
  { id: "sunset", name: "Sunset", core: "#FB923C", edge: "#BE123C", glow: "rgba(251, 146, 60, 0.45)", rim: "#FED7AA" },
  { id: "prism", name: "Prism", core: "#67E8F9", edge: "#A855F7", glow: "rgba(167, 139, 250, 0.50)", rim: "#F5D0FE", iridescent: true },
];

export const SKIN_MAP = new Map(SKINS.map((s) => [s.id, s]));

export const BOT_NAMES = [
  "Mochi", "Pixel", "Nova", "Boba", "Koi", "Vex", "Lumi", "Pebble",
  "Zephyr", "Sora", "Taro", "Nori", "Fizz", "Miso", "Juno", "Echo",
  "Yuzu", "Pip", "Orbit", "Drift",
];

const PERSONALITIES = ["hunter", "farmer", "opportunist"];

export function getSkin(id) {
  return SKIN_MAP.get(id) || SKINS[0];
}

export function massToRadius(mass) {
  return Math.sqrt(Math.max(1, mass)) * 4.4;
}

export function massToSpeed(mass) {
  return Math.max(95, 320 * Math.pow(Math.max(12, mass) / START_MASS, -0.34));
}

export function mergeCooldown(mass) {
  return 8 + mass * 0.025;
}

export function sanitizeName(raw, fallback = "Blob") {
  const cleaned = String(raw ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .slice(0, 16);
  return cleaned || fallback;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function hypot(dx, dy) {
  return Math.sqrt(dx * dx + dy * dy);
}

export class ArenaEngine {
  constructor(options = {}) {
    this.worldSize = options.worldSize || WORLD_SIZE;
    this.foodCount = options.foodCount ?? FOOD_COUNT;
    this.prismFoodCount = options.prismFoodCount ?? PRISM_FOOD_COUNT;
    this.virusCount = options.virusCount ?? VIRUS_COUNT;
    this.desiredBots = options.botCount ?? 14;
    this.random = options.random || Math.random;

    this.time = 0;
    this.nextId = 1;
    this.players = new Map();
    this.foods = [];
    this.ejects = [];
    this.viruses = [];
    this.events = [];
    this.killFeed = [];
    this.botRespawnQueue = [];
    this._botNameIndex = 0;

    this._seedWorld();
  }

  _id(prefix = "e") {
    return `${prefix}${this.nextId++}`;
  }

  _rand(min, max) {
    return min + this.random() * (max - min);
  }

  _seedWorld() {
    this.foods = [];
    this.viruses = [];
    this.ejects = [];
    for (let i = 0; i < this.foodCount; i++) {
      this.foods.push(this._makeFood(false));
    }
    for (let i = 0; i < this.prismFoodCount; i++) {
      this.foods.push(this._makeFood(true));
    }
    for (let i = 0; i < this.virusCount; i++) {
      this.viruses.push(this._makeVirus());
    }
    this.syncBots();
  }

  _makeFood(prism = false) {
    const pad = 48;
    return {
      id: this._id("f"),
      x: this._rand(pad, this.worldSize - pad),
      y: this._rand(pad, this.worldSize - pad),
      mass: prism ? 6 : this.random() < 0.25 ? 2 : 1,
      hue: Math.floor(this._rand(0, 360)),
      prism,
      phase: this._rand(0, Math.PI * 2),
    };
  }

  _makeVirus(x, y, vx = 0, vy = 0) {
    const pad = 220;
    return {
      id: this._id("v"),
      x: x ?? this._rand(pad, this.worldSize - pad),
      y: y ?? this._rand(pad, this.worldSize - pad),
      vx,
      vy,
      mass: VIRUS_MASS,
      feeds: 0,
      angle: this._rand(0, Math.PI * 2),
    };
  }

  findSafeSpawn(radius = massToRadius(START_MASS)) {
    const pad = Math.max(120, radius + 60);
    let bestX = this._rand(pad, this.worldSize - pad);
    let bestY = this._rand(pad, this.worldSize - pad);
    let bestScore = -Infinity;

    for (let attempt = 0; attempt < 16; attempt++) {
      const x = this._rand(pad, this.worldSize - pad);
      const y = this._rand(pad, this.worldSize - pad);
      let minClearance = Infinity;
      for (const player of this.players.values()) {
        if (!player.alive) continue;
        for (const c of player.cells) {
          const d = hypot(c.x - x, c.y - y) - massToRadius(c.mass) - radius;
          if (d < minClearance) minClearance = d;
        }
      }
      for (const v of this.viruses) {
        const d = hypot(v.x - x, v.y - y) - massToRadius(v.mass) - radius;
        if (d < minClearance) minClearance = d;
      }
      if (minClearance > bestScore) {
        bestScore = minClearance;
        bestX = x;
        bestY = y;
      }
      if (minClearance > 260) break;
    }
    return { x: bestX, y: bestY };
  }

  addPlayer({ id, name, skin, isBot = false, startMass = START_MASS }) {
    const pid = id || this._id(isBot ? "bot" : "p");
    const safeSkin = SKIN_MAP.has(skin) ? skin : SKINS[Math.floor(this._rand(0, SKINS.length))].id;
    const safeName = sanitizeName(name, isBot ? "Bot" : "Player");
    const spawn = this.findSafeSpawn(massToRadius(startMass));
    const cell = {
      id: this._id("c"),
      ownerId: pid,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      mass: startMass,
      mergeAt: 0,
      eatPulse: 0,
      phase: this._rand(0, Math.PI * 2),
    };
    const player = {
      id: pid,
      name: safeName,
      skin: safeSkin,
      isBot,
      alive: true,
      input: { dx: 0, dy: 0 },
      aimX: spawn.x + 100,
      aimY: spawn.y,
      cells: [cell],
      personality: isBot ? PERSONALITIES[Math.floor(this._rand(0, PERSONALITIES.length))] : null,
      aiNextSplit: 0,
      aiWanderAngle: this._rand(0, Math.PI * 2),
      aiWanderUntil: 0,
      stats: {
        peakMass: startMass,
        kills: 0,
        foodEaten: 0,
        spawnTime: this.time,
        bestRank: 99,
        killerName: null,
        diedAt: null,
      },
    };
    this.players.set(pid, player);
    return player;
  }

  respawnPlayer(id, { name, skin } = {}) {
    const existing = this.players.get(id);
    if (!existing) {
      return this.addPlayer({ id, name, skin, isBot: false });
    }
    if (name !== undefined) existing.name = sanitizeName(name, existing.name);
    if (skin !== undefined && SKIN_MAP.has(skin)) existing.skin = skin;
    const spawn = this.findSafeSpawn(massToRadius(START_MASS));
    existing.alive = true;
    existing.input = { dx: 0, dy: 0 };
    existing.cells = [{
      id: this._id("c"),
      ownerId: id,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      mass: START_MASS,
      mergeAt: 0,
      eatPulse: 0,
      phase: this._rand(0, Math.PI * 2),
    }];
    existing.stats = {
      peakMass: START_MASS,
      kills: 0,
      foodEaten: 0,
      spawnTime: this.time,
      bestRank: 99,
      killerName: null,
      diedAt: null,
    };
    return existing;
  }

  removePlayer(id) {
    this.players.delete(id);
  }

  setInput(id, dx, dy) {
    const p = this.players.get(id);
    if (!p || !p.alive) return;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const len = hypot(dx, dy);
    if (len > 1) {
      p.input.dx = dx / len;
      p.input.dy = dy / len;
    } else {
      p.input.dx = dx;
      p.input.dy = dy;
    }
  }

  getPlayerMass(player) {
    if (!player || !player.alive) return 0;
    let total = 0;
    for (const c of player.cells) total += c.mass;
    return total;
  }

  getPlayerCenter(player) {
    if (!player || !player.cells.length) {
      return { x: this.worldSize / 2, y: this.worldSize / 2, mass: 0 };
    }
    let sx = 0;
    let sy = 0;
    let total = 0;
    for (const c of player.cells) {
      sx += c.x * c.mass;
      sy += c.y * c.mass;
      total += c.mass;
    }
    return { x: sx / total, y: sy / total, mass: total };
  }

  splitPlayer(id) {
    const p = this.players.get(id);
    if (!p || !p.alive) return false;
    if (p.cells.length >= MAX_CELLS) return false;

    const dirLen = hypot(p.input.dx, p.input.dy);
    const dirX = dirLen > 0.05 ? p.input.dx / dirLen : 1;
    const dirY = dirLen > 0.05 ? p.input.dy / dirLen : 0;

    const current = [...p.cells];
    let didSplit = false;
    for (const c of current) {
      if (p.cells.length >= MAX_CELLS) break;
      if (c.mass < MIN_SPLIT_MASS) continue;

      const half = c.mass / 2;
      c.mass = half;
      const cooldown = this.time + mergeCooldown(half);
      c.mergeAt = Math.max(c.mergeAt, cooldown);

      const r = massToRadius(half);
      const launchSpeed = Math.max(540, 740 - Math.sqrt(half) * 8);
      const child = {
        id: this._id("c"),
        ownerId: id,
        x: clamp(c.x + dirX * r * 1.15, r, this.worldSize - r),
        y: clamp(c.y + dirY * r * 1.15, r, this.worldSize - r),
        vx: dirX * launchSpeed,
        vy: dirY * launchSpeed,
        mass: half,
        mergeAt: cooldown,
        eatPulse: 0.4,
        phase: this._rand(0, Math.PI * 2),
      };
      p.cells.push(child);
      didSplit = true;
      this.events.push({ type: "split", ownerId: id, x: child.x, y: child.y, skin: p.skin });
    }
    return didSplit;
  }

  ejectMass(id) {
    const p = this.players.get(id);
    if (!p || !p.alive) return false;

    const dirLen = hypot(p.input.dx, p.input.dy);
    const dirX = dirLen > 0.05 ? p.input.dx / dirLen : 1;
    const dirY = dirLen > 0.05 ? p.input.dy / dirLen : 0;
    const skin = getSkin(p.skin);

    let ejected = false;
    for (const c of p.cells) {
      if (c.mass < MIN_EJECT_MASS) continue;
      c.mass -= EJECT_COST;
      const r = massToRadius(c.mass);
      const spread = this._rand(-0.08, 0.08);
      const cos = Math.cos(spread);
      const sin = Math.sin(spread);
      const vx = (dirX * cos - dirY * sin) * 760;
      const vy = (dirX * sin + dirY * cos) * 760;
      this.ejects.push({
        id: this._id("ej"),
        ownerId: id,
        x: clamp(c.x + dirX * (r + 14), 12, this.worldSize - 12),
        y: clamp(c.y + dirY * (r + 14), 12, this.worldSize - 12),
        vx,
        vy,
        mass: EJECT_VALUE,
        color: skin.core,
        age: 0,
      });
      ejected = true;
      this.events.push({ type: "eject", ownerId: id, x: c.x + dirX * r, y: c.y + dirY * r, skin: p.skin });
    }
    return ejected;
  }

  syncBots() {
    let humans = 0;
    let bots = 0;
    for (const p of this.players.values()) {
      if (p.isBot) bots++;
      else if (p.alive) humans++;
    }
    const targetBots = Math.max(0, this.desiredBots === 0 ? 0 : Math.max(4, this.desiredBots - Math.max(0, humans - 1)));
    while (bots + this.botRespawnQueue.length < targetBots) {
      this._spawnBot();
      bots++;
    }
  }

  _spawnBot() {
    const name = BOT_NAMES[this._botNameIndex % BOT_NAMES.length];
    this._botNameIndex++;
    const skin = SKINS[Math.floor(this._rand(0, SKINS.length))].id;
    const startMass = START_MASS + Math.floor(this._rand(0, 26));
    return this.addPlayer({ name, skin, isBot: true, startMass });
  }

  step(dt) {
    const stepDt = clamp(dt, 0.001, 0.05);
    this.time += stepDt;
    this.events.length = 0;

    // 1. Process bot respawn queue
    for (let i = this.botRespawnQueue.length - 1; i >= 0; i--) {
      if (this.time >= this.botRespawnQueue[i]) {
        this.botRespawnQueue.splice(i, 1);
        this.syncBots();
      }
    }

    // 2. Update Bot AI steering
    for (const p of this.players.values()) {
      if (p.isBot && p.alive) this._updateBotAI(p);
    }

    // 3. Move player cells & apply launch impulse + passive decay
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      const center = this.getPlayerCenter(p);

      for (const c of p.cells) {
        const speed = massToSpeed(c.mass);
        let moveX = p.input.dx * speed;
        let moveY = p.input.dy * speed;

        // Slight inward pull for multi-cell cohesion when ready to merge
        if (p.cells.length > 1 && this.time >= c.mergeAt) {
          const toCx = center.x - c.x;
          const toCy = center.y - c.y;
          const dist = hypot(toCx, toCy) || 1;
          moveX += (toCx / dist) * 55;
          moveY += (toCy / dist) * 55;
        }

        c.x += (moveX + c.vx) * stepDt;
        c.y += (moveY + c.vy) * stepDt;

        // Exponential damping on split boost velocity
        const damp = Math.exp(-5.5 * stepDt);
        c.vx *= damp;
        c.vy *= damp;
        if (Math.abs(c.vx) < 2) c.vx = 0;
        if (Math.abs(c.vy) < 2) c.vy = 0;

        // Gentle mass decay for very large blobs to keep matches dynamic
        if (c.mass > PASSIVE_DECAY_MIN_MASS) {
          c.mass -= (c.mass - PASSIVE_DECAY_MIN_MASS) * 0.0022 * stepDt;
        }

        c.eatPulse = Math.max(0, c.eatPulse - stepDt * 3.2);

        const r = massToRadius(c.mass);
        c.x = clamp(c.x, r, this.worldSize - r);
        c.y = clamp(c.y, r, this.worldSize - r);
      }

      // 4. Own-cell separation & merging
      for (let i = 0; i < p.cells.length; i++) {
        for (let j = i + 1; j < p.cells.length; j++) {
          const a = p.cells[i];
          const b = p.cells[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = hypot(dx, dy) || 0.001;
          const ra = massToRadius(a.mass);
          const rb = massToRadius(b.mass);
          const minDist = ra + rb;

          if (dist < minDist) {
            const canMerge = this.time >= a.mergeAt && this.time >= b.mergeAt;
            if (canMerge && dist < Math.max(ra, rb) * 0.72) {
              // Merge smaller into larger
              if (a.mass >= b.mass) {
                a.x = (a.x * a.mass + b.x * b.mass) / (a.mass + b.mass);
                a.y = (a.y * a.mass + b.y * b.mass) / (a.mass + b.mass);
                a.mass += b.mass;
                a.eatPulse = Math.min(1, a.eatPulse + 0.35);
                p.cells.splice(j, 1);
                j--;
              } else {
                b.x = (a.x * a.mass + b.x * b.mass) / (a.mass + b.mass);
                b.y = (a.y * a.mass + b.y * b.mass) / (a.mass + b.mass);
                b.mass += a.mass;
                b.eatPulse = Math.min(1, b.eatPulse + 0.35);
                p.cells.splice(i, 1);
                i--;
                break;
              }
            } else if (!canMerge) {
              // Softly push unmergeable own cells apart
              const overlap = (minDist - dist) * 0.45;
              const nx = dx / dist;
              const ny = dy / dist;
              a.x = clamp(a.x - nx * overlap, ra, this.worldSize - ra);
              a.y = clamp(a.y - ny * overlap, ra, this.worldSize - ra);
              b.x = clamp(b.x + nx * overlap, rb, this.worldSize - rb);
              b.y = clamp(b.y + ny * overlap, rb, this.worldSize - rb);
            }
          }
        }
      }
    }

    // 5. Move ejected mass pellets
    for (let i = this.ejects.length - 1; i >= 0; i--) {
      const ej = this.ejects[i];
      ej.age += stepDt;
      ej.x += ej.vx * stepDt;
      ej.y += ej.vy * stepDt;
      const damp = Math.exp(-4.8 * stepDt);
      ej.vx *= damp;
      ej.vy *= damp;
      ej.x = clamp(ej.x, 10, this.worldSize - 10);
      ej.y = clamp(ej.y, 10, this.worldSize - 10);

      // Check if ejected pellet feeds a virus
      let fedVirus = false;
      for (const v of this.viruses) {
        const vr = massToRadius(v.mass);
        if (hypot(ej.x - v.x, ej.y - v.y) < vr + 10) {
          v.feeds += 1;
          v.mass += 6;
          fedVirus = true;
          if (v.feeds >= VIRUS_FEED_MAX) {
            v.feeds = 0;
            v.mass = VIRUS_MASS;
            const len = hypot(ej.vx, ej.vy) || 1;
            const sx = ej.vx / len;
            const sy = ej.vy / len;
            if (this.viruses.length < this.virusCount + 6) {
              this.viruses.push(
                this._makeVirus(
                  clamp(v.x + sx * (vr + 20), 80, this.worldSize - 80),
                  clamp(v.y + sy * (vr + 20), 80, this.worldSize - 80),
                  sx * 680,
                  sy * 680,
                ),
              );
            }
          }
          break;
        }
      }
      if (fedVirus || ej.age > 35) {
        this.ejects.splice(i, 1);
      }
    }

    // 6. Move viruses (if shot)
    for (const v of this.viruses) {
      v.angle += stepDt * 0.45;
      if (Math.abs(v.vx) > 1 || Math.abs(v.vy) > 1) {
        v.x += v.vx * stepDt;
        v.y += v.vy * stepDt;
        const damp = Math.exp(-3.6 * stepDt);
        v.vx *= damp;
        v.vy *= damp;
        const r = massToRadius(v.mass);
        if (v.x < r || v.x > this.worldSize - r) v.vx *= -0.6;
        if (v.y < r || v.y > this.worldSize - r) v.vy *= -0.6;
        v.x = clamp(v.x, r, this.worldSize - r);
        v.y = clamp(v.y, r, this.worldSize - r);
      }
    }

    // 7. Eat food pellets & ejected mass
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      for (const c of p.cells) {
        const cr = massToRadius(c.mass);

        for (let i = this.foods.length - 1; i >= 0; i--) {
          const f = this.foods[i];
          const dx = f.x - c.x;
          const dy = f.y - c.y;
          const eatR = cr + (f.prism ? 8 : 3);
          if (dx * dx + dy * dy < eatR * eatR) {
            c.mass += f.mass;
            c.eatPulse = Math.min(1, c.eatPulse + (f.prism ? 0.55 : 0.18));
            p.stats.foodEaten += 1;
            this.events.push({ type: "eat-food", ownerId: p.id, x: f.x, y: f.y, hue: f.hue, prism: f.prism, mass: f.mass });
            this.foods[i] = this._makeFood(f.prism);
          }
        }

        for (let i = this.ejects.length - 1; i >= 0; i--) {
          const ej = this.ejects[i];
          if (ej.ownerId === p.id && ej.age < 0.35) continue;
          const dx = ej.x - c.x;
          const dy = ej.y - c.y;
          if (dx * dx + dy * dy < (cr + 6) * (cr + 6)) {
            c.mass += ej.mass;
            c.eatPulse = Math.min(1, c.eatPulse + 0.35);
            this.events.push({ type: "eat-food", ownerId: p.id, x: ej.x, y: ej.y, hue: 180, prism: true, mass: ej.mass });
            this.ejects.splice(i, 1);
          }
        }
      }
    }

    // 8. Cell vs Virus collisions (burst large cells into smaller pieces)
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      for (let ci = p.cells.length - 1; ci >= 0; ci--) {
        const c = p.cells[ci];
        if (c.mass < VIRUS_MASS * 1.15) continue;
        const cr = massToRadius(c.mass);

        for (let vi = this.viruses.length - 1; vi >= 0; vi--) {
          const v = this.viruses[vi];
          const vr = massToRadius(v.mass);
          if (hypot(c.x - v.x, c.y - v.y) < cr - vr * 0.25) {
            this._burstCellOnVirus(p, c, v);
            this.viruses.splice(vi, 1);
            if (this.viruses.length < this.virusCount) {
              this.viruses.push(this._makeVirus());
            }
            break;
          }
        }
      }
    }

    // 9. Cell vs Cell eating (between different players)
    const allCells = [];
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      for (const c of p.cells) allCells.push({ player: p, cell: c });
    }
    allCells.sort((a, b) => b.cell.mass - a.cell.mass);
    const deadCellIds = new Set();

    for (let i = 0; i < allCells.length; i++) {
      const predator = allCells[i];
      if (deadCellIds.has(predator.cell.id)) continue;
      const pr = massToRadius(predator.cell.mass);

      for (let j = i + 1; j < allCells.length; j++) {
        const prey = allCells[j];
        if (predator.player.id === prey.player.id) continue;
        if (deadCellIds.has(prey.cell.id)) continue;
        if (predator.cell.mass < prey.cell.mass * EAT_MASS_RATIO) continue;

        const qr = massToRadius(prey.cell.mass);
        const dist = hypot(predator.cell.x - prey.cell.x, predator.cell.y - prey.cell.y);
        if (dist < pr - qr * (1 - EAT_OVERLAP_RATIO)) {
          deadCellIds.add(prey.cell.id);
          predator.cell.mass += prey.cell.mass * 0.92;
          predator.cell.eatPulse = 1;
          this.events.push({
            type: "eat-cell",
            ownerId: predator.player.id,
            victimId: prey.player.id,
            x: prey.cell.x,
            y: prey.cell.y,
            mass: Math.round(prey.cell.mass),
            skin: prey.player.skin,
          });

          // Remove prey cell from victim
          const idx = prey.player.cells.indexOf(prey.cell);
          if (idx >= 0) prey.player.cells.splice(idx, 1);

          if (prey.player.cells.length === 0) {
            prey.player.alive = false;
            prey.player.stats.killerName = predator.player.name;
            prey.player.stats.diedAt = this.time;
            predator.player.stats.kills += 1;
            const killEntry = {
              killer: predator.player.name,
              killerSkin: predator.player.skin,
              victim: prey.player.name,
              victimSkin: prey.player.skin,
              time: this.time,
            };
            this.killFeed.unshift(killEntry);
            if (this.killFeed.length > 6) this.killFeed.pop();
            this.events.push({ type: "kill", ...killEntry, killerId: predator.player.id, victimId: prey.player.id });

            if (prey.player.isBot) {
              this.players.delete(prey.player.id);
              this.botRespawnQueue.push(this.time + 2.2);
            }
          }
        }
      }
    }

    // 10. Update player peak mass & best rank across all alive players
    const leaderboard = this.getLeaderboard(Infinity);
    leaderboard.forEach((entry, index) => {
      const p = this.players.get(entry.id);
      if (!p) return;
      if (entry.mass > p.stats.peakMass) p.stats.peakMass = entry.mass;
      if (index + 1 < p.stats.bestRank) p.stats.bestRank = index + 1;
    });

    return this.events;
  }

  _burstCellOnVirus(player, cell, virus) {
    const slots = MAX_CELLS - player.cells.length;
    const pieces = Math.min(slots, 6);
    cell.mass += virus.mass * 0.45;
    if (pieces > 0) {
      const splitMass = Math.max(18, cell.mass / (pieces + 1));
      cell.mass = splitMass * 1.15;
      const cooldown = this.time + mergeCooldown(splitMass);
      cell.mergeAt = cooldown;
      for (let k = 0; k < pieces; k++) {
        const angle = (Math.PI * 2 * k) / pieces + this._rand(-0.2, 0.2);
        const speed = this._rand(440, 620);
        const r = massToRadius(splitMass);
        player.cells.push({
          id: this._id("c"),
          ownerId: player.id,
          x: clamp(cell.x + Math.cos(angle) * r, r, this.worldSize - r),
          y: clamp(cell.y + Math.sin(angle) * r, r, this.worldSize - r),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          mass: splitMass,
          mergeAt: cooldown,
          eatPulse: 0.6,
          phase: this._rand(0, Math.PI * 2),
        });
      }
    }
    this.events.push({ type: "virus-burst", ownerId: player.id, x: virus.x, y: virus.y });
  }

  _updateBotAI(bot) {
    const center = this.getPlayerCenter(bot);
    let largestCell = bot.cells[0];
    for (const c of bot.cells) {
      if (c.mass > largestCell.mass) largestCell = c;
    }
    const myR = massToRadius(largestCell.mass);

    let steerX = 0;
    let steerY = 0;
    let threatWeight = 0;
    let preyTarget = null;
    let preyDist = Infinity;

    // Scan other players
    for (const other of this.players.values()) {
      if (other.id === bot.id || !other.alive) continue;
      for (const oc of other.cells) {
        const dx = oc.x - center.x;
        const dy = oc.y - center.y;
        const dist = hypot(dx, dy) || 1;
        const oR = massToRadius(oc.mass);

        // Threat avoidance
        if (oc.mass > largestCell.mass * EAT_MASS_RATIO && dist < oR + myR + 280) {
          const urgency = Math.pow(1 - dist / (oR + myR + 280), 2) * 4.5;
          steerX -= (dx / dist) * urgency;
          steerY -= (dy / dist) * urgency;
          threatWeight += urgency;
        } else if (
          largestCell.mass > oc.mass * (EAT_MASS_RATIO + 0.08) &&
          dist < (bot.personality === "hunter" ? 560 : 380)
        ) {
          if (dist < preyDist) {
            preyDist = dist;
            preyTarget = oc;
          }
        }
      }
    }

    // Avoid viruses when big enough to burst
    if (largestCell.mass > VIRUS_MASS * 1.1) {
      for (const v of this.viruses) {
        const dx = v.x - center.x;
        const dy = v.y - center.y;
        const dist = hypot(dx, dy) || 1;
        const danger = myR + massToRadius(v.mass) + 90;
        if (dist < danger) {
          const push = (1 - dist / danger) * 3.5;
          steerX -= (dx / dist) * push;
          steerY -= (dy / dist) * push;
          threatWeight += push;
        }
      }
    }

    // Soft wall avoidance so bots don't trap themselves in corners
    const margin = 220;
    if (center.x < margin) steerX += ((margin - center.x) / margin) * 2.2;
    if (center.x > this.worldSize - margin) steerX -= ((center.x - (this.worldSize - margin)) / margin) * 2.2;
    if (center.y < margin) steerY += ((margin - center.y) / margin) * 2.2;
    if (center.y > this.worldSize - margin) steerY -= ((center.y - (this.worldSize - margin)) / margin) * 2.2;

    if (threatWeight < 0.8) {
      if (preyTarget && (bot.personality !== "farmer" || preyDist < 220)) {
        const dx = preyTarget.x - center.x;
        const dy = preyTarget.y - center.y;
        const dist = hypot(dx, dy) || 1;
        steerX += (dx / dist) * 2.1;
        steerY += (dy / dist) * 2.1;

        // Opportunistic split-kill for hunters
        if (
          bot.personality === "hunter" &&
          this.time > bot.aiNextSplit &&
          bot.cells.length <= 2 &&
          largestCell.mass > preyTarget.mass * 2.4 &&
          largestCell.mass >= 75 &&
          dist > myR * 1.5 &&
          dist < myR * 3.6
        ) {
          bot.input.dx = dx / dist;
          bot.input.dy = dy / dist;
          this.splitPlayer(bot.id);
          bot.aiNextSplit = this.time + 5.5;
        }
      } else {
        // Seek nearest high-value food
        let bestFood = null;
        let bestScore = -Infinity;
        const step = 3; // sample for fast O(100) scan
        const offset = Math.floor(this.time * 10) % step;
        for (let i = offset; i < this.foods.length; i += step) {
          const f = this.foods[i];
          const dx = f.x - center.x;
          const dy = f.y - center.y;
          const dist = hypot(dx, dy) + 1;
          const score = (f.prism ? 8 : f.mass) / dist;
          if (score > bestScore) {
            bestScore = score;
            bestFood = f;
          }
        }
        if (bestFood) {
          const dx = bestFood.x - center.x;
          const dy = bestFood.y - center.y;
          const dist = hypot(dx, dy) || 1;
          steerX += (dx / dist) * 1.4;
          steerY += (dy / dist) * 1.4;
        } else {
          if (this.time > bot.aiWanderUntil) {
            bot.aiWanderAngle = this._rand(0, Math.PI * 2);
            bot.aiWanderUntil = this.time + this._rand(2, 4);
          }
          steerX += Math.cos(bot.aiWanderAngle);
          steerY += Math.sin(bot.aiWanderAngle);
        }
      }
    }

    const len = hypot(steerX, steerY) || 1;
    // Smooth steering turn
    const targetDx = steerX / len;
    const targetDy = steerY / len;
    bot.input.dx = bot.input.dx * 0.8 + targetDx * 0.2;
    bot.input.dy = bot.input.dy * 0.8 + targetDy * 0.2;
  }

  getLeaderboard(limit = 8) {
    const list = [];
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      list.push({
        id: p.id,
        name: p.name,
        skin: p.skin,
        isBot: p.isBot,
        mass: Math.round(this.getPlayerMass(p)),
      });
    }
    list.sort((a, b) => b.mass - a.mass);
    return list.slice(0, limit);
  }

  serializeSnapshot() {
    const players = [];
    const cells = [];
    for (const p of this.players.values()) {
      players.push([
        p.id,
        p.name,
        p.skin,
        p.isBot ? 1 : 0,
        p.alive ? 1 : 0,
        Math.round(p.stats.peakMass),
        p.stats.kills,
        p.stats.bestRank,
        p.stats.killerName || "",
        Math.round(p.input.dx * 100) / 100,
        Math.round(p.input.dy * 100) / 100,
      ]);
      if (p.alive) {
        for (const c of p.cells) {
          cells.push([
            c.id,
            p.id,
            Math.round(c.x * 10) / 10,
            Math.round(c.y * 10) / 10,
            Math.round(c.mass * 10) / 10,
            Math.round(c.eatPulse * 100) / 100,
          ]);
        }
      }
    }
    return {
      t: Math.round(this.time * 100) / 100,
      w: this.worldSize,
      p: players,
      c: cells,
      f: this.foods.map((f) => [f.id, Math.round(f.x), Math.round(f.y), f.mass, f.hue, f.prism ? 1 : 0]),
      e: this.ejects.map((e) => [e.id, Math.round(e.x), Math.round(e.y), e.mass, e.color]),
      v: this.viruses.map((v) => [v.id, Math.round(v.x), Math.round(v.y), Math.round(v.mass), Math.round(v.angle * 100) / 100]),
      kf: this.killFeed.slice(0, 5),
    };
  }
}

export class ClientWorldState {
  constructor() {
    this.worldSize = WORLD_SIZE;
    this.time = 0;
    this.players = new Map();
    this.cells = new Map(); // cellId -> { id, ownerId, x, y, tx, ty, mass, tMass, eatPulse, phase }
    this.foods = [];
    this.ejects = [];
    this.viruses = [];
    this.killFeed = [];
  }

  reset() {
    this.time = 0;
    this.players.clear();
    this.cells.clear();
    this.foods = [];
    this.ejects = [];
    this.viruses = [];
    this.killFeed = [];
  }

  applySnapshot(snap) {
    if (!snap || !Array.isArray(snap.p)) return;
    const snapTime = Number.isFinite(snap.t) ? snap.t : 0;
    if (snapTime < this.time) return;
    this.time = snapTime;
    this.worldSize = snap.w || WORLD_SIZE;

    const nextPlayers = new Map();
    for (const row of snap.p) {
      const [id, name, skin, isBot, alive, peakMass, kills, bestRank, killerName, dx, dy] = row;
      nextPlayers.set(id, {
        id,
        name,
        skin,
        isBot: Boolean(isBot),
        alive: Boolean(alive),
        input: { dx: dx || 0, dy: dy || 0 },
        cells: [],
        stats: { peakMass, kills, bestRank, killerName: killerName || null },
      });
    }

    const seenCells = new Set();
    for (const row of snap.c || []) {
      const [id, ownerId, x, y, mass, eatPulse] = row;
      seenCells.add(id);
      let cell = this.cells.get(id);
      if (!cell) {
        cell = {
          id,
          ownerId,
          x,
          y,
          tx: x,
          ty: y,
          mass,
          tMass: mass,
          eatPulse: eatPulse || 0,
          phase: (id.charCodeAt(id.length - 1) || 0) * 0.7,
        };
        this.cells.set(id, cell);
      } else {
        cell.tx = x;
        cell.ty = y;
        cell.tMass = mass;
        cell.eatPulse = eatPulse || 0;
      }
      const owner = nextPlayers.get(ownerId);
      if (owner) owner.cells.push(cell);
    }

    for (const id of this.cells.keys()) {
      if (!seenCells.has(id)) this.cells.delete(id);
    }

    this.players = nextPlayers;
    this.foods = (snap.f || []).map(([id, x, y, mass, hue, prism], idx) => ({
      id,
      x,
      y,
      mass,
      hue,
      prism: Boolean(prism),
      phase: idx * 0.37,
    }));
    this.ejects = (snap.e || []).map(([id, x, y, mass, color]) => ({ id, x, y, mass, color }));
    this.viruses = (snap.v || []).map(([id, x, y, mass, angle]) => ({ id, x, y, mass, angle }));
    this.killFeed = snap.kf || [];
  }

  interpolate(dt) {
    const alpha = 1 - Math.exp(-16 * clamp(dt, 0.001, 0.05));
    for (const c of this.cells.values()) {
      c.x += (c.tx - c.x) * alpha;
      c.y += (c.ty - c.y) * alpha;
      c.mass += (c.tMass - c.mass) * alpha;
    }
  }

  getPlayerCenter(player) {
    if (!player || !player.cells.length) {
      return { x: this.worldSize / 2, y: this.worldSize / 2, mass: 0 };
    }
    let sx = 0;
    let sy = 0;
    let total = 0;
    for (const c of player.cells) {
      sx += c.x * c.mass;
      sy += c.y * c.mass;
      total += c.mass;
    }
    return { x: sx / total, y: sy / total, mass: total };
  }

  getLeaderboard(limit = 8) {
    const list = [];
    for (const p of this.players.values()) {
      if (!p.alive || !p.cells.length) continue;
      let mass = 0;
      for (const c of p.cells) mass += c.mass;
      list.push({ id: p.id, name: p.name, skin: p.skin, isBot: p.isBot, mass: Math.round(mass) });
    }
    list.sort((a, b) => b.mass - a.mass);
    return list.slice(0, limit);
  }
}
