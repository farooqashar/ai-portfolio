# Made with AI

A gallery of the things I build with AI: websites, tools, agents, knowledge bases and the automations I run every day.

**Live:** [ai.asharfarooq.xyz](https://ai.asharfarooq.xyz)

The site is plain HTML, CSS and JavaScript with no build step. Every card on the page comes from one entry in `projects.json`, so adding a project means adding one entry.

Each project's detail view can be linked directly as `https://ai.asharfarooq.xyz/#<id>`, using the entry's `id`.

Choose **Recently added** in the gallery's Sort menu to see the latest additions first.

## What's in the repo

```
index.html, styles.css, app.js   the gallery page
projects.json                    every project shown on the page
p/<slug>/                        small sites hosted here, served at /p/<slug>/
scripts/new-site.mjs             adds a hosted site and its gallery entry
scripts/check-projects.mjs       checks projects.json before it ships
scripts/test-gallery.mjs         tests the shared gallery
templates/site/                  starter page for a new hosted site
vercel.json, .vercelignore       deploy settings
```

## Add a project

Make changes through a pull request: each one is labelled automatically by the files it touches, and GitHub builds its generated release notes from merged pull requests and their labels. A pull request also gets the `bug`, `enhancement` or `documentation` label of the issue it closes.

There are two ways, depending on where the project lives.

### A small site hosted here

Use this for single-page sites in plain HTML, CSS and JavaScript. One command creates `p/<slug>/` and the gallery entry:

```sh
# Start from a blank page
node scripts/new-site.mjs trip-recap "Trip recap" "One-line summary"

# Or bring in an existing HTML file, or a folder with an index.html
node scripts/new-site.mjs trip-recap "Trip recap" "One-line summary" --from ~/Downloads/recap.html
```

The script also adds a "More things I made with AI" link back to the gallery and the feedback widget. Afterwards, fill in `notes` and `builtWith` for the new entry in `projects.json`, then commit and push.

A hosted site must have an `index.html` at the top of its folder and use relative paths for its own files. See [`p/README.md`](p/README.md).

### Anything else

Sites with a build step, apps with a server, repos and automations stay where they are. Add an entry to `projects.json` by hand:

```json
{
  "id": "short-slug",
  "title": "Project name",
  "kind": "Website",
  "year": 2026,
  "addedAt": "2026-12-20T22:25:44.000Z",
  "summary": "One or two sentences on what it does.",
  "builtWith": ["Claude", "Vercel"],
  "url": "https://live-link",
  "repo": "https://github.com/farooqashar/...",
  "color": "#3A2FE0",
  "glyph": "P",
  "notes": "How it was built: the problem, what AI did, what I did."
}
```

Set `addedAt` once when you add the entry (`node -p 'new Date().toISOString()'` prints the current timestamp). The hosted-site script sets it automatically. Then commit and push. Vercel redeploys on every push to `main`.

### Check before you push

```sh
node scripts/check-projects.mjs
node --test scripts/test-gallery.mjs p/*/test*.mjs
```

The first command validates `projects.json` against the fields below and the folders in `p/`. The second runs the shared gallery and project tests. Pull requests run both commands.

## Entry fields

| Field | Required | What it does |
|---|---|---|
| `id` | yes | Unique slug. For hosted sites it matches the folder name. |
| `title`, `summary` | yes | Card title and one- or two-sentence description. |
| `kind` | yes | Becomes a filter: Website, Tool, Agent, Knowledge base, Automation. A new value adds a new filter. |
| `year` | yes | Shown in the detail view. |
| `addedAt` | yes | When the entry was added to the gallery, as a UTC ISO timestamp with milliseconds. Used for Recently added, not changed on edits. |
| `builtWith` | yes | Tools and tech, shown as tags in the detail view. |
| `notes` | yes | The "How it's built" paragraph in the detail view. |
| `color`, `glyph` | yes | Card cover color and the large character on it. |
| `url` | no | Live link. Use `/p/<slug>/` for hosted sites. |
| `repo` | no | Source link, shown as "View code". |
| `schedule` | no | For automations, e.g. "Every day" or "Weekly". |
| `featured` | no | Makes the card twice as wide. Use sparingly: aim for 5 to 8 at a time, near the top of the file, so they read as the highlights. |
| `wide` | no | Makes the card span the full row. Used for the last card. |

Choose `Website` for things people open and use in a browser, including interactive apps and dashboards, whether static or backed by a server. Reserve `Tool` for MCP servers, CLIs, bots and reusable integrations such as the feedback widget, rather than standalone browser apps. Redirect-only utilities such as goto links are also `Tool`: they route to other pages rather than provide a standalone website experience. `Agent`, `Knowledge base` and `Automation` remain separate categories.

On a wide screen the grid has four columns, and a featured card takes two. If cards and featured cards don't add up to a multiple of four, the last row comes out short, so balance them by featuring or unfeaturing a card.

## Run locally

```sh
python3 -m http.server 8000
```

Open http://localhost:8000. Opening `index.html` directly won't work, because the page loads `projects.json` with `fetch`.

## Deploy

The repo is a Vercel project with no framework and no build command, deploying from `main` to `ai.asharfarooq.xyz`. The domain's DNS is managed outside Vercel, with a CNAME record for `ai` pointing at Vercel.

## Status page

[`/p/status/`](https://ai.asharfarooq.xyz/p/status/) shows which sites were up at the last check. `.github/workflows/status.yml` runs `p/status/check.mjs` once a day and after changes to `projects.json`. It checks every `url` in `projects.json` (plus the main site) and saves the results to the `status-data` branch. That branch holds one commit that is replaced each time, and its own `vercel.json` stops Vercel from building it. Don't merge or delete it: it holds the history. For a check right away, run **Status checks** from the Actions tab.

GitHub pauses scheduled workflows in a public repo after 60 days without activity. If the page says checks are running late, re-enable **Status checks** in the Actions tab.

## Open source page

`/p/open-source/` reads `p/open-source/contributions.json`. To add new pull requests, run `node p/open-source/update.mjs`, write the text for any new project it lists, and commit.

## Friends map

`/p/friends-map/` is built from `p/friends-map/data.json` and `template.html` by `p/friends-map/build.mjs`; the steps are at the top of that script. The page is public, so keep every count in `data.json` at 3 or more. The page's test checks this.

## Control panel

`/p/control-panel/` loads pull requests from GitHub's public search API in the visitor's browser and site checks from the `status-data` branch. Its buttons only change the page. If GitHub doesn't answer, it shows `p/control-panel/snapshot.json`; refresh that with `node p/control-panel/update.mjs`.

## Changelog

Releases are cut monthly and listed on the repo's [Releases](https://github.com/farooqashar/ai-portfolio/releases) page. The site has no version number, so tags use the year and month: `v2026.11` is the release for November 2026. On the 1st of each month, `.github/workflows/monthly-release.yml` releases the previous month with notes generated from the PRs merged since the last release. Fixes are listed first, so a PR labelled `bug` appears under "Fixes" even when it also touches the site or gallery. It does nothing if no PRs were merged since the last release.

For an off-cycle release, run the **Monthly release** workflow manually from the Actions tab. A manual run releases the current month, so a run on November 20 tags `v2026.11`. If the month already has a release, the tag gets a suffix and the title says which update it is: `v2026.11.1` is "November 2026 (update 1)", then `v2026.11.2`, and so on.
