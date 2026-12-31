import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");

// The page is public, so visitors must be able to tell the made-up people from real ones
test("the made-up authors and starter comments are labelled", () => {
  assert.match(html, /Its authors and starter comments are made up\./);
  assert.match(html, /x\.seed \? '<span class="op">Sample<\/span>'/);
});

// The page's script contains a "</body>" string, so tags added at the first match would break it
test("the page's script is intact", () => {
  const start = html.indexOf("<script>\nwindow.DB") + "<script>".length;
  assert.doesNotThrow(() => new Function(html.slice(start, html.indexOf("</script>", start))));
  assert.ok(html.indexOf('class="home-link"') > html.indexOf("</script>", start));
});
