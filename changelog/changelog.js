(async function () {
  const list = document.getElementById("releases");
  const loading = document.getElementById("loading");
  const notice = document.getElementById("notice");
  const group = document.getElementById("filter-group");
  const status = document.getElementById("results-status");

  const CACHE_KEY = "changelog:v1";
  const CACHE_MS = 10 * 60 * 1000;
  const FETCH_MS = 10 * 1000;

  // marked and DOMPurify load async, so the feed never waits on the CDN. Re-render once they arrive
  let rendered = false;
  document.querySelectorAll("script.md-lib").forEach((s) => s.addEventListener("load", () => rendered && renderList()));

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const releasesUrl = (r) => `https://github.com/${r.repo}/releases`;
  const repoLinks = (repos) => `<ul>${repos.map((r) => `<li><a href="${esc(releasesUrl(r))}">${esc(r.label)}</a> on GitHub</li>`).join("")}</ul>`;

  let repos = [];
  try {
    const res = await fetch("../changelog.json", { cache: "no-cache" });
    repos = await res.json();
  } catch (e) {
    loading.textContent = "The changelog couldn't load. Refresh the page to try again.";
    return;
  }

  // Each repo is fetched on its own, so one failure doesn't hide the others.
  // A stalled request is aborted, body included, so it counts as failed instead of holding up the rest
  async function fetchRepo(r) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_MS);
    let data;
    try {
      const res = await fetch(`https://api.github.com/repos/${r.repo}/releases?per_page=20`, { headers: { Accept: "application/vnd.github+json" }, signal: ctrl.signal });
      if (!res.ok) throw new Error(`${r.repo}: HTTP ${res.status}`);
      data = await res.json();
    } finally {
      clearTimeout(timer);
    }
    return data
      .filter((x) => !x.draft && !x.prerelease && x.published_at)
      .map((x) => ({ repo: r.repo, name: x.name, tag: x.tag_name, date: x.published_at, body: x.body || "", url: x.html_url }));
  }

  function readCache() {
    try {
      const c = JSON.parse(sessionStorage.getItem(CACHE_KEY));
      const sameRepos = c && JSON.stringify(c.repos) === JSON.stringify(repos.map((r) => r.repo));
      return sameRepos && Date.now() - c.at < CACHE_MS ? c.releases : null;
    } catch { return null; }
  }
  function writeCache(releases) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), repos: repos.map((r) => r.repo), releases }));
    } catch {}
  }

  let releases = readCache();
  let failed = [];
  if (!releases) {
    const results = await Promise.allSettled(repos.map(fetchRepo));
    releases = [];
    results.forEach((res, i) => res.status === "fulfilled" ? releases.push(...res.value) : failed.push(repos[i]));
    releases.sort((a, b) => b.date.localeCompare(a.date));
    // Only a complete result is cached, so a failed repo is tried again on the next visit
    if (!failed.length) writeCache(releases);
  }
  loading.hidden = true;

  if (failed.length) {
    notice.hidden = false;
    notice.innerHTML = `<p>${failed.length === repos.length ? "Release notes couldn't load right now" : "Some release notes couldn't load right now"}. GitHub may be limiting requests, so try again in a few minutes, or read them on GitHub:</p>${repoLinks(failed)}`;
  }

  const labelOf = (repo) => (repos.find((r) => r.repo === repo) || {}).label || repo;
  const date = (iso) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  const canRender = () => typeof marked !== "undefined" && typeof DOMPurify !== "undefined";
  const renderBody = (md) => canRender()
    ? DOMPurify.sanitize(marked.parse(md))
    : `<p style="white-space:pre-wrap">${esc(md)}</p>`;

  // Filters, with counts, same as the gallery.
  // A repo that loaded with no stable releases gets no chip, since it would only lead to an empty view.
  // A failed repo keeps its chip: its count is unknown, not zero
  let active = "All";
  const hasChip = (r) => failed.includes(r) || releases.some((x) => x.repo === r.repo);
  function renderFilters() {
    const options = [{ repo: "All", label: "Everything" }, ...repos.filter(hasChip)];
    if (!options.some((r) => r.repo === active)) active = "All";
    group.innerHTML = options.map((r) => {
      const n = r.repo === "All" ? releases.length : releases.filter((x) => x.repo === r.repo).length;
      return `<button class="chip" type="button" data-repo="${esc(r.repo)}" aria-pressed="${r.repo === active}">${esc(r.label)}<span class="count">${n}</span></button>`;
    }).join("");
  }
  group.addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    active = b.dataset.repo;
    renderFilters();
    renderList();
  });

  function renderList() {
    rendered = true;
    const shown = releases.filter((x) => active === "All" || x.repo === active);
    list.innerHTML = shown.map((x) => `<li>
      <article class="release">
        <div class="release-head">
          <span class="release-repo">${esc(labelOf(x.repo))}</span>
          <time datetime="${esc(x.date)}">${esc(date(x.date))}</time>
        </div>
        <h2><a href="${esc(x.url)}">${esc(x.name || x.tag)}</a>${x.name && x.name !== x.tag ? `<span class="release-tag">${esc(x.tag)}</span>` : ""}</h2>
        ${x.body.trim() ? `<div class="release-body">${renderBody(x.body)}</div>` : ""}
        <a class="release-link" href="${esc(x.url)}">View on GitHub</a>
      </article>
    </li>`).join("");

    if (!shown.length) {
      const ok = repos.filter((r) => !failed.includes(r) && (active === "All" || r.repo === active));
      loading.hidden = !ok.length;
      if (ok.length) loading.textContent = "No releases yet.";
    } else {
      loading.hidden = true;
    }

    // One short count for screen readers, set only when it changes, so re-rendering once marked and DOMPurify load says nothing
    // A failed repo is unknown, not empty, so an empty result that includes one says the notes couldn't load
    const lost = failed.filter((r) => active === "All" || r.repo === active);
    let msg = shown.length ? `${shown.length} ${shown.length === 1 ? "release" : "releases"}`
      : !lost.length ? "No releases"
      : lost.length === (active === "All" ? repos.length : 1) ? "Release notes couldn't load"
      : "No releases, and some release notes couldn't load";
    if (active !== "All") msg += ` from ${labelOf(active)}`;
    if (status.textContent !== msg) status.textContent = msg;
  }

  renderFilters();
  renderList();
})();
