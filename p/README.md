# Hosted sites

Each folder here is one small site, served at `/p/<folder>/`.

A site in this folder must:

- Have an `index.html` at the top of its folder.
- Use relative paths for its own files (`style.css`, `img/logo.png`). Paths starting with `/` point at the gallery's root instead.
- Be plain HTML, CSS and JavaScript. Anything with a build step, an `npm install` or a server gets its own repo and is linked from the gallery.

Libraries loaded from a CDN are fine. Each must use an exact version (`d3@7.9.2`, not `d3@7`) and an `integrity` attribute with `crossorigin="anonymous"`, hashed from the exact file referenced.

Keep a site's own tests and data maintenance scripts in its folder. Name Node tests `test.mjs` or `test-*.mjs` so the shared checks find them.

Add a site with `node scripts/new-site.mjs`. See the [main README](../README.md).
