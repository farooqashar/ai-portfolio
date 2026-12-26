import { getSkin, massToRadius, VIRUS_MASS } from "./engine.mjs";

const THEMES = {
  dark: {
    bgOuter: "#050814",
    bgInner: "#0B1226",
    gridLine: "rgba(125, 165, 255, 0.065)",
    gridMajor: "rgba(125, 165, 255, 0.13)",
    borderGlow: "rgba(56, 242, 230, 0.55)",
    borderStroke: "#38F2E6",
    outsideTint: "rgba(2, 4, 12, 0.65)",
    labelColor: "#FFFFFF",
    labelStroke: "rgba(6, 10, 24, 0.85)",
    moteColor: "rgba(148, 197, 255, 0.16)",
  },
  light: {
    bgOuter: "#EEF2F9",
    bgInner: "#FAFBFD",
    gridLine: "rgba(30, 41, 59, 0.06)",
    gridMajor: "rgba(30, 41, 59, 0.12)",
    borderGlow: "rgba(14, 165, 233, 0.45)",
    borderStroke: "#0EA5E9",
    outsideTint: "rgba(148, 163, 184, 0.22)",
    labelColor: "#FFFFFF",
    labelStroke: "rgba(15, 23, 42, 0.78)",
    moteColor: "rgba(59, 130, 246, 0.14)",
  },
};

export class ArenaRenderer {
  constructor(canvas, minimapCanvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas ? minimapCanvas.getContext("2d") : null;

    this.themeName = "dark";
    this.camera = { x: 1600, y: 1600, zoom: 1 };
    this.shake = 0;
    this.particles = [];
    this.rings = [];
    this.floaters = [];
    this.motes = Array.from({ length: 48 }, () => ({
      x: Math.random() * 3200,
      y: Math.random() * 3200,
      r: 1.5 + Math.random() * 2.5,
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 0.7,
    }));

    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.resize();
  }

  setTheme(name) {
    this.themeName = name === "light" ? "light" : "dark";
  }

  resize() {
    if (!this.canvas) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
  }

  spawnParticles(x, y, color, count = 10, speed = 180) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        r: 2.5 + Math.random() * 4.5,
        color,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
      });
    }
    if (this.particles.length > 260) {
      this.particles.splice(0, this.particles.length - 260);
    }
  }

  spawnRing(x, y, color, maxR = 90) {
    this.rings.push({ x, y, color, r: 10, maxR, life: 0.45, maxLife: 0.45 });
  }

  spawnFloater(x, y, text, color = "#FFFFFF") {
    this.floaters.push({ x, y, text, color, life: 0.95, maxLife: 0.95 });
  }

  addShake(amount) {
    this.shake = Math.min(18, this.shake + amount);
  }

  consumeEvents(events, localPlayerId) {
    for (const ev of events) {
      if (ev.type === "eat-food") {
        const col = ev.prism ? `hsl(${ev.hue}, 95%, 68%)` : `hsl(${ev.hue}, 88%, 62%)`;
        this.spawnParticles(ev.x, ev.y, col, ev.prism ? 12 : 4, ev.prism ? 190 : 95);
        if (ev.prism && ev.ownerId === localPlayerId) {
          this.spawnFloater(ev.x, ev.y - 12, `+${ev.mass}`, "#FEF08A");
        }
      } else if (ev.type === "eat-cell") {
        const skin = getSkin(ev.skin);
        this.spawnParticles(ev.x, ev.y, skin.core, 22, 290);
        this.spawnRing(ev.x, ev.y, skin.core, 110);
        if (ev.ownerId === localPlayerId) {
          this.spawnFloater(ev.x, ev.y - 18, `+${ev.mass}`, skin.rim);
          this.addShake(7);
        }
      } else if (ev.type === "split") {
        const skin = getSkin(ev.skin);
        this.spawnParticles(ev.x, ev.y, skin.rim, 10, 210);
        if (ev.ownerId === localPlayerId) this.addShake(3.5);
      } else if (ev.type === "virus-burst") {
        this.spawnParticles(ev.x, ev.y, "#34D399", 28, 340);
        this.spawnRing(ev.x, ev.y, "#34D399", 160);
        if (ev.ownerId === localPlayerId) {
          this.spawnFloater(ev.x, ev.y - 20, "BURST!", "#6EE7B7");
          this.addShake(11);
        }
      }
    }
  }

  updateCamera(world, focusPlayer, dt) {
    let targetX = world.worldSize / 2;
    let targetY = world.worldSize / 2;
    let targetZoom = 0.72;

    if (focusPlayer && focusPlayer.alive && focusPlayer.cells.length > 0) {
      const center = world.getPlayerCenter(focusPlayer);
      targetX = center.x + (focusPlayer.input?.dx || 0) * 34;
      targetY = center.y + (focusPlayer.input?.dy || 0) * 34;
      const totalR = massToRadius(center.mass);
      const minDim = Math.min(this.width, this.height);
      const scaleFactor = Math.max(0.75, minDim / 900);
      targetZoom = Math.max(0.32, Math.min(1.15, (52 / (totalR + 34)) * 1.15 * scaleFactor));
    } else {
      // Gently orbit around top player when in lobby or spectating
      const lb = world.getLeaderboard(1);
      if (lb.length) {
        const leader = world.players.get(lb[0].id);
        if (leader && leader.cells.length) {
          const c = world.getPlayerCenter(leader);
          targetX = c.x;
          targetY = c.y;
          targetZoom = 0.68;
        }
      }
    }

    const lerp = 1 - Math.exp(-7 * dt);
    this.camera.x += (targetX - this.camera.x) * lerp;
    this.camera.y += (targetY - this.camera.y) * lerp;
    this.camera.zoom += (targetZoom - this.camera.zoom) * lerp;
    this.shake = Math.max(0, this.shake - dt * 28);
  }

  updateEffects(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-4.5 * dt);
      p.vy *= Math.exp(-4.5 * dt);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.life -= dt;
      if (ring.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const prog = 1 - ring.life / ring.maxLife;
      ring.r = 12 + ring.maxR * (1 - Math.pow(1 - prog, 3));
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const fl = this.floaters[i];
      fl.life -= dt;
      if (fl.life <= 0) {
        this.floaters.splice(i, 1);
        continue;
      }
      fl.y -= 42 * dt;
    }
  }

  render(world, localPlayerId, nowSec) {
    const ctx = this.ctx;
    const theme = THEMES[this.themeName];
    const W = this.width;
    const H = this.height;
    const ws = world.worldSize;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Backdrop
    const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.5, 40, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    bgGrad.addColorStop(0, theme.bgInner);
    bgGrad.addColorStop(1, theme.bgOuter);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Camera transform with subtle screen shake
    const shakeX = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake ? (Math.random() - 0.5) * this.shake : 0;

    ctx.translate(W * 0.5 + shakeX, H * 0.5 + shakeY);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);

    const halfW = (W * 0.5) / this.camera.zoom + 160;
    const halfH = (H * 0.5) / this.camera.zoom + 160;
    const minX = this.camera.x - halfW;
    const maxX = this.camera.x + halfW;
    const minY = this.camera.y - halfH;
    const maxY = this.camera.y + halfH;

    // 2. Arena Grid
    const gridStep = 80;
    const startX = Math.max(0, Math.floor(minX / gridStep) * gridStep);
    const endX = Math.min(ws, Math.ceil(maxX / gridStep) * gridStep);
    const startY = Math.max(0, Math.floor(minY / gridStep) * gridStep);
    const endY = Math.min(ws, Math.ceil(maxY / gridStep) * gridStep);

    ctx.lineWidth = 1;
    for (let x = startX; x <= endX; x += gridStep) {
      ctx.strokeStyle = x % 320 === 0 ? theme.gridMajor : theme.gridLine;
      ctx.beginPath();
      ctx.moveTo(x, Math.max(0, startY));
      ctx.lineTo(x, Math.min(ws, endY));
      ctx.stroke();
    }
    for (let y = startY; y <= endY; y += gridStep) {
      ctx.strokeStyle = y % 320 === 0 ? theme.gridMajor : theme.gridLine;
      ctx.beginPath();
      ctx.moveTo(Math.max(0, startX), y);
      ctx.lineTo(Math.min(ws, endX), y);
      ctx.stroke();
    }

    // 3. Ambient floating motes
    ctx.fillStyle = theme.moteColor;
    for (const m of this.motes) {
      const mx = m.x + Math.sin(nowSec * m.speed + m.phase) * 18;
      const my = m.y + Math.cos(nowSec * m.speed * 0.8 + m.phase) * 18;
      if (mx < minX || mx > maxX || my < minY || my > maxY) continue;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Arena Boundary
    ctx.save();
    ctx.strokeStyle = theme.borderStroke;
    ctx.lineWidth = 5;
    ctx.shadowColor = theme.borderGlow;
    ctx.shadowBlur = 22;
    ctx.strokeRect(0, 0, ws, ws);
    ctx.restore();

    // 5. Food pellets & Prism orbs
    for (const f of world.foods) {
      if (f.x < minX || f.x > maxX || f.y < minY || f.y > maxY) continue;
      const pulse = 1 + Math.sin(nowSec * 3.2 + (f.phase || 0)) * 0.14;
      if (f.prism) {
        const r = 11.5 * pulse;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(nowSec * 1.4 + (f.phase || 0));
        const hue = (f.hue + nowSec * 55) % 360;
        ctx.shadowColor = `hsla(${hue}, 100%, 65%, 0.8)`;
        ctx.shadowBlur = 18;
        ctx.fillStyle = `hsl(${hue}, 95%, 68%)`;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rad = k % 2 === 0 ? r : r * 0.52;
          const ang = (k * Math.PI) / 4;
          if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const r = (f.mass > 1 ? 7.2 : 5.4) * pulse;
        ctx.fillStyle = `hsla(${f.hue}, 92%, 64%, 0.25)`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, r * 1.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `hsl(${f.hue}, 92%, 66%)`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Ejected mass pellets
    for (const ej of world.ejects) {
      if (ej.x < minX || ej.x > maxX || ej.y < minY || ej.y > maxY) continue;
      ctx.save();
      ctx.fillStyle = ej.color || "#38F2E6";
      ctx.shadowColor = ej.color || "#38F2E6";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(ej.x, ej.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.beginPath();
      ctx.arc(ej.x - 3, ej.y - 3, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. Shockwave rings
    for (const ring of this.rings) {
      const alpha = Math.max(0, ring.life / ring.maxLife);
      ctx.save();
      ctx.strokeStyle = ring.color;
      ctx.globalAlpha = alpha * 0.7;
      ctx.lineWidth = 4 * alpha;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 8. Gather cells & viruses sorted by mass (smaller underneath, larger on top)
    const drawList = [];
    for (const p of world.players.values()) {
      if (!p.alive) continue;
      for (const c of p.cells) {
        const r = massToRadius(c.mass);
        if (c.x + r < minX || c.x - r > maxX || c.y + r < minY || c.y - r > maxY) continue;
        drawList.push({ kind: "cell", mass: c.mass, player: p, cell: c, r });
      }
    }
    for (const v of world.viruses) {
      const r = massToRadius(v.mass);
      if (v.x + r < minX || v.x - r > maxX || v.y + r < minY || v.y - r > maxY) continue;
      drawList.push({ kind: "virus", mass: v.mass, virus: v, r });
    }
    drawList.sort((a, b) => a.mass - b.mass);

    // Track leader ID for tiny crown icon
    const top1 = world.getLeaderboard(1)[0]?.id;

    for (const item of drawList) {
      if (item.kind === "virus") {
        this._drawVirus(ctx, item.virus, item.r, nowSec);
      } else {
        this._drawBlobCell(ctx, item.player, item.cell, item.r, nowSec, item.player.id === localPlayerId, item.player.id === top1, theme);
      }
    }

    // 9. Sparkle particles
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * alpha, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 10. Floating combat text
    for (const fl of this.floaters) {
      const alpha = Math.max(0, fl.life / fl.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "800 20px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(5, 8, 20, 0.8)";
      ctx.strokeText(fl.text, fl.x, fl.y);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, fl.x, fl.y);
      ctx.restore();
    }

    ctx.restore();

    // 11. Render minimap
    this._renderMinimap(world, localPlayerId);
  }

  _drawVirus(ctx, v, r, nowSec) {
    const spikes = 20;
    const pulse = 1 + Math.sin(nowSec * 3.5 + v.x * 0.01) * 0.03;
    const outerR = r * 1.08 * pulse;
    const innerR = r * 0.88 * pulse;

    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.angle || 0);

    ctx.shadowColor = "rgba(16, 185, 129, 0.55)";
    ctx.shadowBlur = 18;

    const grad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, outerR);
    grad.addColorStop(0, "rgba(110, 231, 183, 0.85)");
    grad.addColorStop(0.6, "rgba(16, 185, 129, 0.72)");
    grad.addColorStop(1, "rgba(4, 120, 87, 0.9)");

    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const rad = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / spikes;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#6EE7B7";
    ctx.stroke();

    // Inner nucleus
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(209, 250, 229, 0.45)";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawBlobCell(ctx, player, cell, r, nowSec, isLocal, isLeader, theme) {
    const skin = getSkin(player.skin);
    const pulseScale = 1 + (cell.eatPulse || 0) * 0.08;
    const rad = r * pulseScale;

    ctx.save();
    ctx.translate(cell.x, cell.y);

    // Resolve iridescent prism color if applicable
    let core = skin.core;
    let edge = skin.edge;
    let rim = skin.rim;
    let glow = skin.glow;
    if (skin.iridescent) {
      const h1 = (nowSec * 45 + (cell.phase || 0) * 40) % 360;
      const h2 = (h1 + 65) % 360;
      core = `hsl(${h1}, 95%, 70%)`;
      edge = `hsl(${h2}, 85%, 52%)`;
      rim = `hsl(${h1}, 100%, 88%)`;
      glow = `hsla(${h1}, 95%, 65%, 0.5)`;
    }

    // Soft-body organic jelly contour
    const points = 32;
    const pts = [];
    const wobbleAmp = Math.min(4.2, 1.3 + rad * 0.025 + (cell.eatPulse || 0) * 2.5);
    const phase = cell.phase || 0;
    for (let i = 0; i < points; i++) {
      const a = (i / points) * Math.PI * 2;
      const w1 = Math.sin(a * 3 + nowSec * 3.1 + phase) * wobbleAmp * 0.55;
      const w2 = Math.cos(a * 5 - nowSec * 2.4 + phase * 1.7) * wobbleAmp * 0.35;
      const rr = rad + w1 + w2;
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }

    const buildPath = () => {
      ctx.beginPath();
      const last = pts[points - 1];
      const first = pts[0];
      ctx.moveTo((last[0] + first[0]) * 0.5, (last[1] + first[1]) * 0.5);
      for (let i = 0; i < points; i++) {
        const cur = pts[i];
        const nxt = pts[(i + 1) % points];
        ctx.quadraticCurveTo(cur[0], cur[1], (cur[0] + nxt[0]) * 0.5, (cur[1] + nxt[1]) * 0.5);
      }
      ctx.closePath();
    };

    // Outer bioluminescent halo
    ctx.shadowColor = glow;
    ctx.shadowBlur = isLocal ? 26 : 16;

    const grad = ctx.createRadialGradient(-rad * 0.28, -rad * 0.28, rad * 0.1, 0, 0, rad * 1.05);
    grad.addColorStop(0, rim);
    grad.addColorStop(0.32, core);
    grad.addColorStop(1, edge);

    buildPath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Crisp rim stroke
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(2.2, Math.min(5, rad * 0.065));
    ctx.strokeStyle = isLocal ? "#FFFFFF" : rim;
    ctx.globalAlpha = isLocal ? 0.85 : 0.55;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Glossy jelly highlight arc
    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    ctx.beginPath();
    ctx.ellipse(-rad * 0.26, -rad * 0.34, rad * 0.32, rad * 0.17, -Math.PI / 5, 0, Math.PI * 2);
    ctx.fill();

    // Expressive eyes tracking movement direction
    if (rad >= 16) {
      const lookX = player.input?.dx || 0;
      const lookY = player.input?.dy || 0;
      const eyeOffset = rad * 0.24;
      const eyeY = -rad * 0.14;
      const eyeR = Math.max(3.2, Math.min(11, rad * 0.14));
      const pupilR = eyeR * 0.54;
      const shiftX = lookX * eyeR * 0.38;
      const shiftY = lookY * eyeR * 0.38;

      [-eyeOffset, eyeOffset].forEach((ex) => {
        ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
        ctx.beginPath();
        ctx.arc(ex, eyeY, eyeR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#0F172A";
        ctx.beginPath();
        ctx.arc(ex + shiftX, eyeY + shiftY, pupilR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(ex + shiftX - pupilR * 0.32, eyeY + shiftY - pupilR * 0.32, pupilR * 0.32, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Crown on #1 player
    if (isLeader && rad >= 24) {
      const cy = -rad - 12;
      ctx.fillStyle = "#FACC15";
      ctx.strokeStyle = "rgba(15, 23, 42, 0.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-11, cy + 7);
      ctx.lineTo(-13, cy - 5);
      ctx.lineTo(-5, cy + 1);
      ctx.lineTo(0, cy - 8);
      ctx.lineTo(5, cy + 1);
      ctx.lineTo(13, cy - 5);
      ctx.lineTo(11, cy + 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Player name & mass label
    if (rad >= 18) {
      const fontSize = Math.max(11, Math.min(28, rad * 0.36));
      ctx.font = `700 ${fontSize}px 'Plus Jakarta Sans', system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = Math.max(2.5, fontSize * 0.22);
      ctx.lineJoin = "round";
      ctx.strokeStyle = theme.labelStroke;
      ctx.fillStyle = theme.labelColor;
      const textY = rad * 0.22;
      ctx.strokeText(player.name, 0, textY);
      ctx.fillText(player.name, 0, textY);

      if (rad >= 34) {
        const massFont = Math.max(10, fontSize * 0.62);
        ctx.font = `600 ${massFont}px 'JetBrains Mono', ui-monospace, monospace`;
        ctx.lineWidth = 2.5;
        const mText = `${Math.round(cell.mass)}`;
        ctx.strokeText(mText, 0, textY + fontSize * 0.92);
        ctx.fillStyle = "rgba(255,255,255,0.88)";
        ctx.fillText(mText, 0, textY + fontSize * 0.92);
      }
    }

    ctx.restore();
  }

  _renderMinimap(world, localPlayerId) {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const size = this.minimapCanvas.width;
    const ws = world.worldSize;
    const scale = size / ws;

    ctx.clearRect(0, 0, size, size);

    // Subtle quadrant crosshairs
    ctx.strokeStyle = this.themeName === "dark" ? "rgba(148, 163, 184, 0.14)" : "rgba(15, 23, 42, 0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();

    // Viruses
    ctx.fillStyle = "rgba(52, 211, 153, 0.55)";
    for (const v of world.viruses) {
      ctx.beginPath();
      ctx.arc(v.x * scale, v.y * scale, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Players
    for (const p of world.players.values()) {
      if (!p.alive || !p.cells.length) continue;
      const isMe = p.id === localPlayerId;
      const skin = getSkin(p.skin);
      for (const c of p.cells) {
        const dotR = isMe ? Math.max(3.5, massToRadius(c.mass) * scale * 1.35) : Math.max(2, massToRadius(c.mass) * scale * 1.15);
        ctx.fillStyle = isMe ? "#FFFFFF" : p.isBot ? skin.core : "#38F2E6";
        ctx.globalAlpha = isMe ? 1 : p.isBot ? 0.65 : 0.95;
        ctx.beginPath();
        ctx.arc(c.x * scale, c.y * scale, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}

export function drawSkinPreview(canvas, skinId, nowSec = 0) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const skin = getSkin(skinId);
  const cx = w / 2;
  const cy = h / 2;
  const rad = Math.min(w, h) * 0.34;

  let core = skin.core;
  let edge = skin.edge;
  let rim = skin.rim;
  let glow = skin.glow;
  if (skin.iridescent) {
    const h1 = (nowSec * 70) % 360;
    const h2 = (h1 + 65) % 360;
    core = `hsl(${h1}, 95%, 70%)`;
    edge = `hsl(${h2}, 85%, 52%)`;
    rim = `hsl(${h1}, 100%, 88%)`;
    glow = `hsla(${h1}, 95%, 65%, 0.5)`;
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.shadowColor = glow;
  ctx.shadowBlur = 18;

  const grad = ctx.createRadialGradient(-rad * 0.25, -rad * 0.25, rad * 0.1, 0, 0, rad * 1.05);
  grad.addColorStop(0, rim);
  grad.addColorStop(0.35, core);
  grad.addColorStop(1, edge);

  ctx.beginPath();
  const pts = 24;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rr = rad + Math.sin(a * 3 + nowSec * 3.5) * 1.5;
    const x = Math.cos(a) * rr;
    const y = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = rim;
  ctx.stroke();

  // Glossy highlight
  ctx.fillStyle = "rgba(255,255,255,0.32)";
  ctx.beginPath();
  ctx.ellipse(-rad * 0.25, -rad * 0.34, rad * 0.3, rad * 0.16, -Math.PI / 5, 0, Math.PI * 2);
  ctx.fill();

  // Eyes
  const eyeOffset = rad * 0.25;
  const eyeY = -rad * 0.08;
  const eyeR = rad * 0.17;
  [-eyeOffset, eyeOffset].forEach((ex) => {
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(ex, eyeY, eyeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0F172A";
    ctx.beginPath();
    ctx.arc(ex + Math.cos(nowSec * 1.2) * 1.5, eyeY + Math.sin(nowSec * 1.2) * 1.2, eyeR * 0.55, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore();
}
