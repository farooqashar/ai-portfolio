// Turns GitHub's public search results into what the control panel shows.
// Used by the page, update.mjs and test.mjs.

const OWNER = "farooqashar";
// is:public matters when update.mjs runs with a token that can see private repos
const search = (q, n) => `https://api.github.com/search/issues?q=${encodeURIComponent(`user:${OWNER} is:pr is:public ${q}`)}&sort=updated&per_page=${n}`;
export const OPEN_URL = search("is:open archived:false", 100);
export const MERGED_URL = search("is:merged", 30);

/** Who opened it: me, an AI agent, or a bot that bumps dependencies. */
export function source(login) {
  if (login === OWNER || login === "asharfarooqmit") return "me";
  if (/^(dependabot|renovate)/i.test(login)) return "deps";
  if (/devin|cursor|copilot|claude|codex|tessl|jules/i.test(login)) return "agent";
  return "other";
}

export function toItem(raw) {
  const repo = raw.repository_url.split("/").pop();
  return {
    id: `${repo}#${raw.number}`,
    repo,
    number: raw.number,
    title: raw.title,
    from: source(raw.user.login),
    by: raw.user.login.replace(/\[bot\]$/, ""),
    draft: Boolean(raw.draft),
    opened: raw.created_at,
    closed: raw.closed_at || null,
    url: raw.html_url,
  };
}

export function toPanel(open, merged, now = new Date()) {
  for (const r of [open, merged]) {
    if (!Array.isArray(r?.items) || r.incomplete_results) throw new Error("GitHub returned a partial result");
  }
  return {
    updated: now.toISOString(),
    openTotal: open.total_count,
    mergedTotal: merged.total_count,
    open: open.items.map(toItem),
    merged: merged.items.map(toItem).sort((a, b) => b.closed.localeCompare(a.closed)).slice(0, 8),
  };
}

/** Dependency bumps grouped by repo, biggest pile first. */
export function byRepo(items) {
  const groups = new Map();
  for (const i of items) groups.set(i.repo, [...(groups.get(i.repo) || []), i]);
  return [...groups].map(([repo, list]) => ({ repo, list })).sort((a, b) => b.list.length - a.list.length || a.repo.localeCompare(b.repo));
}
