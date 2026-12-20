(async function () {
  const grid = document.getElementById("grid");
  const empty = document.getElementById("empty");
  const group = document.getElementById("filter-group");
  const dialog = document.getElementById("detail");
  const search = document.getElementById("search");
  const sort = document.getElementById("sort");
  const status = document.getElementById("results-status");

  let projects = [];
  try {
    const res = await fetch("projects.json", { cache: "no-cache" });
    projects = await res.json();
  } catch (e) {
    grid.innerHTML = "";
    empty.hidden = false;
    empty.textContent = "Projects couldn't load. Refresh the page to try again.";
    return;
  }

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isLocal = (u) => typeof u === "string" && u.startsWith("/");
  const host = (u) => {
    try {
      const url = new URL(u, location.href);
      return isLocal(u) ? (location.host || "") + url.pathname.replace(/\/$/, "") : url.hostname.replace(/^www\./, "");
    } catch { return ""; }
  };

  // Filters, with counts
  const kinds = ["All", ...new Set(projects.map((p) => p.kind))];
  let active = "All";
  function renderFilters() {
    group.innerHTML = kinds.map((k) => {
      const n = k === "All" ? projects.length : projects.filter((p) => p.kind === k).length;
      const label = k === "All" ? "Everything" : k + "s";
      return `<button class="chip" type="button" data-kind="${esc(k)}" aria-pressed="${k === active}">${esc(label)}<span class="count">${n}</span></button>`;
    }).join("");
  }
  group.addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    active = b.dataset.kind;
    renderFilters();
    renderGrid();
  });

  // Search and sort
  const haystack = (p) => [p.title, p.summary, p.kind, p.notes, p.schedule, ...(p.builtWith || [])].join(" ").toLowerCase();
  const sorters = {
    recent: (a, b) => (b.addedAt ?? "").localeCompare(a.addedAt ?? ""),
    az: (a, b) => a.title.localeCompare(b.title),
    za: (a, b) => b.title.localeCompare(a.title),
    kind: (a, b) => a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title),
  };
  search.addEventListener("input", renderGrid);
  sort.addEventListener("change", renderGrid);

  function renderGrid() {
    const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = projects
      .filter((p) => active === "All" || p.kind === active)
      .filter((p) => { const h = haystack(p); return terms.every((t) => h.includes(t)); });
    if (sorters[sort.value]) list.sort(sorters[sort.value]);
    // Featured and wide sizes balance the curated layout, so only keep them there
    const curated = active === "All" && !terms.length && sort.value === "picked";
    empty.hidden = list.length > 0;
    grid.innerHTML = list.map((p) => {
      const where = p.url ? host(p.url) : p.schedule ? `Runs ${p.schedule.toLowerCase()}` : p.repo ? p.repo.replace(/^https?:\/\//, "") : "";
      const cls = !curated ? "" : p.wide ? "wide" : p.featured ? "featured" : "";
      return `<li class="${cls}">
        <article class="card" data-id="${esc(p.id)}" style="--c:${esc(p.color)}">
          <div class="cover" aria-hidden="true"><span class="kind">${esc(p.kind)}</span><span class="glyph">${esc(p.glyph || p.title[0])}</span></div>
          <div class="card-body">
            <h2><button class="card-open" type="button">${esc(p.title)}</button></h2>
            <p>${esc(p.summary)}</p>
            ${where ? `<span class="where">${esc(where)}</span>` : ""}
          </div>
        </article>
      </li>`;
    }).join("");
    cols = 0;
    if (curated) fillLastRow();
    announce(list.length, terms.join(" "));
  }

  // One short count for screen readers, set only when it changes so the cards themselves are never read out
  function announce(n, query) {
    let msg = n ? `${n} ${n === 1 ? "project" : "projects"}` : "No projects";
    if (active !== "All") msg += ` in ${active}s`;
    if (query) msg += ` ${n === 1 ? "matches" : "match"} "${query}"`;
    if (n && sort.value !== "picked") msg += `, sorted ${sort.selectedOptions[0].text}`;
    if (status.textContent !== msg) status.textContent = msg;
  }

  // Stretch the last card of the curated grid so the row before the wide card ends flush
  let cols = 0;
  function fillLastRow() {
    const tracks = getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean);
    if (tracks.length === cols) return;
    cols = tracks.length;
    const items = [...grid.children].filter((li) => !li.classList.contains("wide"));
    items.forEach((li) => { li.classList.remove("fill"); li.style.removeProperty("--span"); });
    if (cols < 2 || !items.length) return;
    const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
    const step = parseFloat(tracks[0]) + gap;
    const span = (li) => Math.round((li.offsetWidth + gap) / step);
    const top = Math.max(...items.map((li) => li.offsetTop));
    const row = items.filter((li) => li.offsetTop === top);
    const left = cols - row.reduce((n, li) => n + span(li), 0);
    if (left <= 0) return;
    const last = row[row.length - 1];
    last.style.setProperty("--span", span(last) + left);
    last.classList.add("fill");
  }
  new ResizeObserver(() => { if (grid.querySelector(".wide")) fillLastRow(); }).observe(grid);

  grid.addEventListener("click", (e) => {
    const card = e.target.closest(".card");
    if (!card) return;
    const p = projects.find((x) => x.id === card.dataset.id);
    if (!p) return;
    openDetail(p);
    if (location.hash !== "#" + p.id) history.pushState({ detail: p.id }, "", "#" + p.id);
  });

  // Each detail has its own address, /#<id>, so it can be shared and Back closes it.
  // Entries this page pushed carry { detail } in history.state, which survives Back/Forward.
  let syncing = false;
  const bareUrl = () => location.pathname + location.search;
  function syncHash() {
    let id = "";
    try { id = decodeURIComponent(location.hash.slice(1)); } catch {}
    const p = id && projects.find((x) => x.id === id);
    if (p) { if (!dialog.open || dialog.dataset.id !== p.id) openDetail(p); }
    else if (dialog.open) { syncing = true; dialog.close(); }
  }
  window.addEventListener("popstate", syncHash);
  window.addEventListener("hashchange", syncHash);
  dialog.addEventListener("close", () => {
    // A close caused by navigation already has the right URL
    if (syncing) { syncing = false; return; }
    if (!location.hash) return;
    if (history.state && history.state.detail) history.back();
    else history.replaceState(null, "", bareUrl());
  });

  function openDetail(p) {
    const cover = document.getElementById("detail-cover");
    cover.style.setProperty("--c", p.color);
    cover.innerHTML = `<span>${esc(p.glyph || p.title[0])}</span>`;
    document.getElementById("detail-meta").textContent = [p.kind, p.year, p.schedule && `Runs ${p.schedule.toLowerCase()}`].filter(Boolean).join(", ");
    document.getElementById("detail-title").textContent = p.title;
    document.getElementById("detail-summary").textContent = p.summary;
    document.getElementById("detail-notes").textContent = p.notes || "";
    document.getElementById("detail-tools").innerHTML = (p.builtWith || []).map((t) => `<li>${esc(t)}</li>`).join("");
    const actions = [];
    const openLabel = p.kind === "Website" ? "Visit site" : "Open it";
    if (p.url) actions.push(isLocal(p.url)
      ? `<a class="btn primary" href="${esc(p.url)}">${openLabel}</a>`
      : `<a class="btn primary" href="${esc(p.url)}" target="_blank" rel="noopener">${openLabel}</a>`);
    if (p.repo) actions.push(`<a class="btn" href="${esc(p.repo)}" target="_blank" rel="noopener">View code</a>`);
    document.getElementById("detail-actions").innerHTML = actions.join("");
    dialog.dataset.id = p.id;
    if (!dialog.open) dialog.showModal();
  }
  document.getElementById("detail-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });

  renderFilters();
  renderGrid();
  syncHash();
})();
