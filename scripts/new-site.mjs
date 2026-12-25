#!/usr/bin/env node
// Add a frontend site to the portfolio: creates p/<slug>/ and a gallery entry.
//
//   node scripts/new-site.mjs <slug> "Title" "One-line summary" [--from <file-or-folder>]
//
// --from copies an existing HTML file (becomes index.html) or a whole folder
// (must contain index.html). Without it, a starter page is created.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const fromIdx = args.indexOf("--from");
const from = fromIdx >= 0 ? args.splice(fromIdx, 2)[1] : null;
const [slug, title, summary = ""] = args;

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

if (!slug || !title || (fromIdx >= 0 && (!from || from.startsWith("--")))) fail('Usage: node scripts/new-site.mjs <slug> "Title" "Summary" [--from <file-or-folder>]');
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail("Slug must be lowercase letters, numbers and hyphens, like trip-recap-2026.");

const dest = path.join(root, "p", slug);
if (fs.existsSync(dest)) fail(`p/${slug} already exists. Pick another slug or edit that folder directly.`);

const projectsFile = path.join(root, "projects.json");
const projects = JSON.parse(fs.readFileSync(projectsFile, "utf8"));
if (projects.some((p) => p.id === slug)) fail(`projects.json already has an entry with id "${slug}".`);

// Check --from before creating anything, so a bad path leaves no empty p/<slug>/ behind
const src = from ? path.resolve(from) : null;
if (src) {
  if (!fs.existsSync(src)) fail(`Nothing found at ${from}.`);
  if (fs.statSync(src).isDirectory() && !fs.existsSync(path.join(src, "index.html"))) fail(`${from} has no index.html.`);
}

fs.mkdirSync(dest, { recursive: true });

if (src) {
  if (fs.statSync(src).isDirectory()) {
    fs.cpSync(src, dest, { recursive: true });
  } else {
    fs.copyFileSync(src, path.join(dest, "index.html"));
  }
  // Add the link back to the gallery and the feedback widget, unless the page already has them
  const indexPath = path.join(dest, "index.html");
  let html = fs.readFileSync(indexPath, "utf8");
  const insert = (tag) => (/<\/body>/i.test(html) ? html.replace(/<\/body>/i, () => tag + "</body>") : html + tag);
  if (!html.includes('class="home-link"')) {
    html = insert(
      '\n<a class="home-link" href="/" style="position:fixed;right:16px;bottom:16px;z-index:9999;' +
        "padding:8px 14px;border-radius:999px;background:#15192B;color:#fff;" +
        'font:600 14px/1 system-ui,sans-serif;text-decoration:none;box-shadow:0 2px 8px rgba(0,0,0,.2)">' +
        "More things I made with AI</a>\n"
    );
  }
  // Only a <script> that loads the widget counts, not one inside an HTML comment
  const hasWidget = /<script\b[^>]*\bsrc=["']?[^"'>\s]*feedback-relay\.asharfarooq\.workers\.dev\/widget\.js/i.test(html.replace(/<!--[\s\S]*?-->/g, ""));
  if (!hasWidget) {
    html = insert(
      "<!-- Feedback widget (github.com/farooqashar/feedback-relay) -->\n" +
        `<script src="https://feedback-relay.asharfarooq.workers.dev/widget.js" data-project="AI Portfolio · ${esc(title)}" data-bottom="58" defer></script>\n`
    );
  }
  // Use the gallery's tab icon, unless the page already sets its own
  // A <link> counts when its own rel attribute (not data-rel) lists the "icon" token
  const hasIcon = (html.replace(/<!--[\s\S]*?-->/g, "").match(/<link\b[^>]*>/gi) || []).some((tag) => {
    const rel = tag.match(/\srel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i);
    return !!rel && (rel[1] ?? rel[2] ?? rel[3]).toLowerCase().split(/\s+/).includes("icon");
  });
  if (!hasIcon) {
    const icon = '<link rel="icon" href="/favicon.svg">\n';
    if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, () => icon + "</head>");
    else if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>/i, (m) => m + "\n" + icon);
    // No head tags: keep the doctype first, or the page drops into quirks mode
    else if (/^\s*<!doctype\b[^>]*>/i.test(html)) html = html.replace(/^\s*<!doctype\b[^>]*>/i, (m) => m + "\n" + icon);
    else html = icon + html;
  }
  fs.writeFileSync(indexPath, html);
} else {
  const tpl = fs.readFileSync(path.join(root, "templates", "site", "index.html"), "utf8");
  // Function replacements, so a "$" in the title or summary stays literal
  fs.writeFileSync(path.join(dest, "index.html"), tpl.replaceAll("{{TITLE}}", () => esc(title)).replaceAll("{{SUMMARY}}", () => esc(summary)));
}

// Pick a cover color not already used in the gallery
const palette = ["#E4572E", "#1B998B", "#3A2FE0", "#F2B134", "#C1292E", "#5B8E7D", "#7B5EA7", "#00798C", "#D1495B", "#3D5A80", "#EDAE49", "#2A9D8F", "#E76F51", "#4A1942", "#6D6875"];
const used = new Set(projects.map((p) => p.color));
const color = palette.find((c) => !used.has(c)) || palette[projects.length % palette.length];

const now = new Date();
const entry = {
  id: slug,
  title,
  kind: "Website",
  year: now.getFullYear(),
  addedAt: now.toISOString(),
  summary,
  builtWith: ["Claude"],
  url: `/p/${slug}/`,
  color,
  glyph: title.trim()[0].toUpperCase(),
  notes: "",
};

// New sites go just before "This portfolio", which closes out the grid
const lastIdx = projects.findIndex((p) => p.id === "this-site");
projects.splice(lastIdx >= 0 ? lastIdx : projects.length, 0, entry);
fs.writeFileSync(projectsFile, JSON.stringify(projects, null, 2) + "\n");

console.log(`Created p/${slug}/ and added "${title}" to projects.json.`);
console.log(`Fill in "notes" and "builtWith" in projects.json, then commit and push.`);
console.log(`It will be live at /p/${slug}/`);
