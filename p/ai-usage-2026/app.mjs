import * as D from "./data.mjs";
import { formatNumber, tokensSince, monthIndex, linearScale, logScale } from "./chart.mjs";

const $ = (id) => document.getElementById(id);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const sourceIds = Object.keys(D.SOURCES);

function cite(keys) {
  return keys.map((k) => `<a class="cite" href="#src-${k}" aria-label="Source ${sourceIds.indexOf(k) + 1}">${sourceIds.indexOf(k) + 1}</a>`).join("");
}
document.querySelectorAll("[data-cite]").forEach((el) => { el.innerHTML = cite(el.dataset.cite.split(",")); });

$("source-list").innerHTML = sourceIds
  .map((k) => `<li id="src-${k}"><a href="${D.SOURCES[k][1]}" target="_blank" rel="noopener noreferrer">${D.SOURCES[k][0]}</a></li>`)
  .join("");

/* ---------- reveal and count up ---------- */
function onceVisible(el, run) {
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    run();
  }, { threshold: 0.2 });
  io.observe(el);
}

$("stats").innerHTML = D.BIG_NUMBERS.map((n) => `
  <article class="stat">
    <p class="stat-value">${n.prefix ?? ""}<span>${formatNumber(n.value, n.decimals)}</span>${n.suffix ?? ""}</p>
    <p>${n.label} ${cite(n.src)}</p>
  </article>`).join("");

if (!still) {
  document.querySelectorAll(".stat-value span").forEach((el, i) => {
    const { value, decimals } = D.BIG_NUMBERS[i];
    onceVisible(el, () => {
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / 1400);
        el.textContent = formatNumber(value * (1 - (1 - t) ** 3), decimals);
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  });
}

const opened = performance.now();
setInterval(() => {
  $("ticker").textContent = formatNumber(tokensSince(performance.now() - opened, D.API_TOKENS_PER_MINUTE));
}, still ? 1000 : 80);

/* ---------- chart helpers ---------- */
const svg = (w, h, label, body) => `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${body}</svg>`;
const text = (x, y, s, anchor = "middle", cls = "tick") => `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}">${s}</text>`;

function bars(el, rows, max) {
  el.innerHTML = rows.map(([label, value, shown, color]) => `
    <div class="bar-row">
      <span class="bar-label">${label}</span>
      <span class="bar-track"><span class="bar-fill" style="--w:${(value / max) * 100}%;${color ? `background:${color}` : ""}"></span></span>
      <span class="bar-value">${shown}</span>
    </div>`).join("");
}

function fitWidth(el, draw) {
  let width = 0;
  const redraw = () => { if (el.clientWidth !== width) draw((width = el.clientWidth)); };
  redraw();
  new ResizeObserver(redraw).observe(el);
}

/* ---------- ChatGPT growth ---------- */
fitWidth($("wau"), (W) => {
  const H = 300, first = monthIndex(D.CHATGPT_WAU[0][0]), last = monthIndex(D.CHATGPT_WAU.at(-1)[0]);
  const x = linearScale(first, last, 50, W - 30), y = linearScale(0, 1300, H - 30, 15);
  const pts = D.CHATGPT_WAU.map(([m, v]) => [x(monthIndex(m)), y(v), m, v]);
  const line = pts.map(([a, b], i) => `${i ? "L" : "M"}${a},${b}`).join("");
  const grid = [0, 300, 600, 900, 1200].map((v) => `<line x1="50" x2="${W - 30}" y1="${y(v)}" y2="${y(v)}" class="gridline"/>${text(42, y(v) + 4, v, "end")}`).join("");
  const years = [2024, 2025, 2026].map((yr) => text(x(monthIndex(`${yr}-01`)), H - 8, yr)).join("");
  const name = (m) => new Date(`${m}-15`).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  $("wau").innerHTML = svg(W, H, "ChatGPT weekly users rose from 100 million in November 2023 to 1.2 billion in September 2026",
    `<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#10c8a0" stop-opacity=".45"/><stop offset="1" stop-color="#10c8a0" stop-opacity="0"/></linearGradient></defs>
    ${grid}${years}<path d="${line}L${pts.at(-1)[0]},${y(0)}L${pts[0][0]},${y(0)}Z" fill="url(#fade)"/>
    <path d="${line}" class="line" style="stroke:#10c8a0"/>
    ${pts.map(([a, b, m, v]) => `<circle cx="${a}" cy="${b}" r="7" class="dot" fill="#10c8a0" tabindex="0" data-tip="${name(m)}: ${formatNumber(v)} million weekly users"/>`).join("")}`);
});
["pointerover", "focusin", "click"].forEach((t) => $("wau").addEventListener(t, (e) => { if (e.target.dataset.tip) $("wau-readout").textContent = e.target.dataset.tip; }));
$("wau-readout").textContent = "September 2026: 1,200 million weekly users";

/* ---------- adoption ---------- */
$("waffle").innerHTML = Array.from({ length: 100 }, (_, i) => `<i${i < Math.round(D.DIFFUSION.world) ? ' class="on"' : ""}></i>`).join("");
$("waffle-note").textContent = `${D.DIFFUSION.world}% worldwide: ${D.DIFFUSION.north}% in the Global North, ${D.DIFFUSION.south}% in the Global South.`;
bars($("countries"), D.COUNTRIES.map(([c, v]) => [c, v, `${v.toFixed(1)}%`, c.startsWith("United States") ? "#f6c945" : ""]), 80);

function toggle(el, options, onPick, initial) {
  el.innerHTML = options.map(([id, label]) => `<button type="button" data-id="${id}" aria-pressed="false">${label}</button>`).join("");
  const pick = (id) => {
    el.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === id)));
    onPick(id);
  };
  el.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) pick(b.dataset.id); });
  pick(initial);
}

bars($("pew"), D.PEW_AGES.map((a) => [a, 0, ""]), 70);
toggle($("pew-toggle"), Object.keys(D.PEW).map((y) => [y, y]), (year) => {
  $("pew").querySelectorAll(".bar-row").forEach((row, i) => {
    row.querySelector(".bar-fill").style.setProperty("--w", `${(D.PEW[year][i] / 70) * 100}%`);
    row.querySelector(".bar-value").textContent = `${D.PEW[year][i]}%`;
  });
}, "2026");

/* ---------- traffic share ---------- */
{
  const months = D.SHARE_MONTHS.map(monthIndex);
  const names = D.SHARE_MONTHS.map((m) => new Date(`${m}-15`).toLocaleDateString("en-US", { month: "short" }));
  const full = names.map((n, i) => `${n} ’${D.SHARE_MONTHS[i].slice(2, 4)}`);
  let picked = null;
  const highlight = () => $("share").querySelectorAll("g").forEach((g) => g.classList.toggle("dim", picked !== null && g.dataset.name !== picked));

  fitWidth($("share"), (W) => {
    const H = 320, y = linearScale(0, 70, H - 30, 10);
    const scale = linearScale(months[0], months.at(-1), 50, W - 30), x = (i) => scale(months[i]);
    let next = Infinity;
    const ticks = names.map((_, i) => i).reverse().filter((i) => next - x(i) >= 30 && (next = x(i), true));
    const grid = [0, 20, 40, 60].map((v) => `<line x1="50" x2="${W - 30}" y1="${y(v)}" y2="${y(v)}" class="gridline"/>${text(42, y(v) + 4, `${v}%`, "end")}`).join("");
    const series = D.SHARE.map((s) => `<g data-name="${s.name}">
      <path class="line" style="stroke:${s.color}" d="${s.values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("")}"/>
      ${s.values.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${s.color}"/>`).join("")}</g>`).join("");
    const edge = (i) => (i <= 0 ? 0 : i >= months.length ? W : (x(i - 1) + x(i)) / 2);
    const hits = full.map((m, i) => `<rect x="${edge(i)}" y="0" width="${edge(i + 1) - edge(i)}" height="${H}" fill="transparent" data-i="${i}" tabindex="0" aria-label="${m}"/>`).join("");
    $("share").innerHTML = svg(W, H, "Traffic share of AI assistants: ChatGPT fell from 66% to 55.6% while Claude rose from 2% to 13.2%",
      grid + ticks.map((i) => text(x(i), H - 8, i ? names[i] : full[i])).join("") + series + hits);
    highlight();
  });

  const read = (i) => { $("share-readout").textContent = `${full[i]}: ${D.SHARE.map((s) => `${s.name} ${s.values[i]}%`).join(" · ")}`; };
  ["pointerover", "focusin", "click"].forEach((t) => $("share").addEventListener(t, (e) => { if (e.target.dataset.i) read(+e.target.dataset.i); }));
  read(months.length - 1);

  $("share-legend").innerHTML = D.SHARE.map((s) => `<button type="button" aria-pressed="false" data-name="${s.name}"><i style="background:${s.color}"></i>${s.name}</button>`).join("");
  $("share-legend").addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    const on = button.getAttribute("aria-pressed") !== "true";
    $("share-legend").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(on && b === button)));
    picked = on ? button.dataset.name : null;
    highlight();
  });
}

/* ---------- column charts ---------- */
function columns(el, label, points, scale, unit = "") {
  const W = Math.max(360, points.length * 110), slot = W / points.length, base = 230;
  const names = points.map(([n]) => (n.length * 9 > slot ? n.replace(" ", "\n") : n).split("\n"));
  const H = base + 10 + 20 * Math.max(...names.map((n) => n.length));
  const y = scale(Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[1])), base, 30);
  el.innerHTML = svg(W, H, `${label}: ${points.map(([n, v]) => `${n} ${v}`).join(", ")}`, points.map(([, v], i) => {
    const top = y(v), cx = slot * i + slot / 2;
    return `<rect class="col" x="${cx - slot * 0.3}" y="${top}" width="${slot * 0.6}" height="${base - top}" rx="6"/>
      ${text(cx, top - 8, formatNumber(v, Number.isInteger(v) ? 0 : 1) + unit, "middle", "value")}${names[i].map((line, j) => text(cx, base + 20 * (j + 1), line)).join("")}`;
  }).join(""));
}
const fromZero = (_, max, a, b) => linearScale(0, max, a, b);
const logged = (min, max, a, b) => logScale(min / 3, max, a, b);

toggle($("token-toggle"), [["google", "Google"], ["china", "China"], ["api", "APIs per minute"]], (id) => {
  const s = D.TOKEN_SERIES[id];
  $("token-title").innerHTML = `${s.label}, ${s.unit ? "" : "trillions of tokens, "}${id === "api" ? "linear" : "log"} scale ${cite(s.src)}`;
  $("token-note").textContent = s.note;
  columns($("token-chart"), s.label, s.points, id === "api" ? fromZero : logged, s.unit ?? "T");
}, "google");

columns($("nvidia"), "NVIDIA quarterly revenue in billions of dollars", D.NVIDIA, fromZero);
columns($("energy"), "Data centre electricity in TWh", [["2025", 485], ["2030 (projected)", 950]], fromZero);

bars($("capex"), D.CAPEX.map(([c, lo, hi]) => [c, hi, lo === hi ? `~$${lo}B` : `$${lo}–${hi}B`]), 220);

const isSmall = ([, , b]) => b < 100;
const largest = (rows) => Math.max(...rows.flatMap(([, a, b]) => [a, b]));
const bigMax = largest(D.GARTNER), smallMax = largest(D.GARTNER.filter(isSmall));
$("gartner").innerHTML = D.GARTNER.map((row, i) => {
  const [name, a, b] = row, max = isSmall(row) ? smallMax : bigMax;
  const zoom = isSmall(row) && !isSmall(D.GARTNER[i - 1]) ? `<p class="note">Smaller categories, bars zoomed ${Math.round(bigMax / smallMax)}×</p>` : "";
  return `${zoom}
  <div class="bar-row">
    <span class="bar-label">${name}</span>
    <span class="bar-pair">
      <span class="bar-track"><span class="bar-fill y25" style="--w:${(a / max) * 100}%"></span></span>
      <span class="bar-track"><span class="bar-fill" style="--w:${(b / max) * 100}%"></span></span>
    </span>
    <span class="bar-value"><small>${formatNumber(a, 1)}</small>${formatNumber(b, 1)}</span>
  </div>`;
}).join("");

bars($("vc"), D.VC.map((v) => [v.q, v.total, `$${v.total}B · AI ${v.label}`]), 300);

/* ---------- run rate ---------- */
{
  const W = 440, H = 260, x = linearScale(monthIndex("2025-12"), monthIndex("2026-09"), 40, W - 30), y = linearScale(0, 70, H - 30, 20);
  const grid = [0, 20, 40, 60].map((v) => `<line x1="40" x2="${W - 30}" y1="${y(v)}" y2="${y(v)}" class="gridline"/>${text(32, y(v) + 4, v, "end")}`).join("");
  const ticks = [["2025-12", "Dec ’25"], ["2026-03", "Mar"], ["2026-06", "Jun"], ["2026-09", "Sep"]].map(([m, l]) => text(x(monthIndex(m)), H - 8, l)).join("");
  $("run-rate").innerHTML = svg(W, H, "Run rates: Anthropic 9 to 65 billion dollars, OpenAI 25 to about 50 billion dollars", grid + ticks + D.RUN_RATE.map((s) => `
    <path class="line" style="stroke:${s.color}" d="${s.points.map(([m, v], i) => `${i ? "L" : "M"}${x(monthIndex(m))},${y(v)}`).join("")}"/>
    ${s.points.map(([m, v]) => `<circle cx="${x(monthIndex(m))}" cy="${y(v)}" r="4" fill="${s.color}"/>${text(x(monthIndex(m)), y(v) - 10, v, "middle", "value")}`).join("")}`).join(""));
  $("rate-key").innerHTML = D.RUN_RATE.map((s) => `<i style="background:${s.color}"></i>${s.name} `).join("");
}

/* ---------- rings ---------- */
function rings(el, items) {
  el.innerHTML = items.map(([pct, label]) => `
    <figure><div class="ring" style="--p:${pct}"><b>${pct}%</b></div><figcaption>${label}</figcaption></figure>`).join("");
}
rings($("dev-rings"), [[80, "use AI at least an hour a day"], [62, "like using AI"], [48, "trust it when they can easily verify it"]]);
rings($("org-rings"), [[89, "use AI in at least one function"], [56, "use it in three or more"], [44, "are scaling it company-wide"]]);

/* ---------- timeline ---------- */
const kinds = ["all", ...new Set(D.TIMELINE.map((t) => t[1]))];
toggle($("timeline-toggle"), kinds.map((k) => [k, k[0].toUpperCase() + k.slice(1)]), (kind) => {
  $("timeline-list").innerHTML = D.TIMELINE.filter((t) => kind === "all" || t[1] === kind).map(([date, k, title, body, src]) => `
    <li class="${k}"><time>${date}</time><h3>${title}</h3><p>${body} ${cite([src])}</p></li>`).join("");
}, "all");

/* ---------- reveal bars ---------- */
document.querySelectorAll(".bars").forEach((el) => {
  if (still) return el.classList.add("shown");
  onceVisible(el, () => el.classList.add("shown"));
});

/* ---------- hero particle field ---------- */
{
  const canvas = $("stars"), ctx = canvas.getContext("2d");
  let dots = [], w = 0, h = 0, visible = true;
  const size = () => {
    w = canvas.width = canvas.offsetWidth;
    h = canvas.height = canvas.offsetHeight;
    dots = Array.from({ length: Math.min(110, Math.round(w / 10)) }, () => ({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - 0.5) * 0.3, vy: (Math.random() - 0.5) * 0.3 }));
    draw();
  };
  function draw() {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#8fa8ff";
    for (const [i, a] of dots.entries()) {
      ctx.fillRect(a.x, a.y, 2, 2);
      for (const b of dots.slice(i + 1)) {
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > 100) continue;
        ctx.strokeStyle = `rgba(143,168,255,${(1 - d / 100) * 0.25})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }
  const frame = () => {
    if (visible) {
      for (const d of dots) {
        d.x = (d.x + d.vx + w) % w;
        d.y = (d.y + d.vy + h) % h;
      }
      draw();
    }
    requestAnimationFrame(frame);
  };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
  addEventListener("resize", size);
  size();
  if (!still) requestAnimationFrame(frame);
}
