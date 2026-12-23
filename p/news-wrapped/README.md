# The Year, Everywhere

## Visual experience

The page pairs a dark, animated globe cover with an editorial archive, original
SVG moment illustrations, scroll reveals, rising monthly bars, count-up totals,
and color-shifting chapter transitions. It remains a static site with no new
runtime dependencies or changes to the sourced news snapshot.

The header's **Pause motion** control stops decorative animation and smooth
scrolling for this visit. The operating system's reduced-motion preference
automatically disables animation (including changes made while the page is open).
Content is never hidden waiting for an animation; unsupported animation or
intersection-observer APIs leave a readable static page.

A plain HTML/CSS/JavaScript world-news Wrapped, served at `/p/news-wrapped/`.
No build, credentials, third-party frontend libraries, or live news API.

## Coverage

The checked-in snapshot contains **7,401 dispatches**, January 1–December 21,
2026 inclusive. December is partial. Each dispatch keeps its reporting links,
date, Wikipedia entry, original topic category, and parent story context.
The twelve source-page revision links are in `news.json` and the site's
Sources & attribution dialog.

This is not every story in the world, an independently verified newswire,
or a ranking of importance. It is an extraction of externally sourced
news list entries from the **English-language Wikipedia Current events
portal**. Unsourced entries and heading-only parents are excluded. Sourced
parent updates and their sourced sub-updates are kept separately. Updates on
the same event remain separate dispatches. Reporting may be revised, links
may break, and publishers may have paywalls. Region tags use keyword matches
against summaries, context and linked article titles; they are approximate,
can overlap, and fall back to “Global / unclear.” Russia and Türkiye are in
Europe; Egypt is in Africa. These are browsing conventions, not assertions
about borders or identities.

Counts describe this collection: chart bars count dispatches; source-domain
totals count distinct linked hostnames, not independent newsrooms. Featured
moments and one recap entry per month are selected entry points, not an
objective list of the year's biggest events. The hero globe is decorative.

## Local use

Serve the repo root with `python3 -m http.server 8080`, then open
`http://localhost:8080/p/news-wrapped/`. File URLs do not support fetching the
static dataset. The news experience works without third-party requests;
the portfolio's standard feedback widget is the only external script.

Search supports multiple words (AND), including source names. Month, topic,
region and saved filters combine. Filters and story links are URL-addressable.
Saved stories stay in this browser's local storage; when unavailable, they
last for the current visit. No personal data is sent by the archive.

## Refresh the snapshot

Python 3 standard library only. This reads at most twelve monthly pages,
not the linked publisher articles:

```sh
python3 p/news-wrapped/import-news.py --through 2026-12-21
```

The command refuses future cutoffs, non-2026 years, empty monthly extractions,
and incomplete fetches (it only writes the snapshot after all pages succeed).
Review changes before committing. If the cutoff changes, update the explicitly
dated UI copy in `index.html` and `app.js`, and review the curated highlight
IDs and counts in this README. A normal site visit never runs the importer.

## Checks

```sh
node --test p/news-wrapped/test.mjs
python3 p/news-wrapped/test-import.py
node scripts/check-projects.mjs
```

The tests validate dataset dates, sourcing, topic/region coverage, revision
provenance, filter combinations, saved stories, URL parsing, and extraction
of nested/unsourced/future-dated fixture entries without network access.

## Attribution

Summaries are adapted from Wikipedia's Current events portal by its
contributors, **CC BY-SA 4.0**:
https://creativecommons.org/licenses/by-sa/4.0/

Adaptations include shortened headlines, normalized topic labels and automated
region tags. The adapted summaries in `news.json` are distributed under the
same license. Each monthly page's permanent revision URL is provided in the
dataset. Original reporting remains the property of its publishers; the site
links to it rather than copying full articles.
