// Refresh the bundled NYC DCP 2020 NTA outlines. Not used at runtime.
// node scripts/build-nyc-neighborhoods.mjs
import fs from 'node:fs/promises';

const source = 'https://data.cityofnewyork.us/resource/9nt8-h7nd.json?$limit=1000';
const response = await fetch(source);
if (!response.ok) throw new Error(`NYC Open Data: HTTP ${response.status}`);
const rows = await response.json();
if (rows.length < 250) throw new Error('Incomplete NYC dataset; refusing to overwrite the map.');

function segmentDistanceSquared(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = dx || dy ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0;
  return (p[0] - a[0] - t * dx) ** 2 + (p[1] - a[1] - t * dy) ** 2;
}

// Douglas-Peucker, at roughly 3 metres. This is a game, not a boundary survey.
function simplify(points) {
  if (points.length <= 4) return points;
  const keep = new Set([0, points.length - 1]);
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let max = 0.00003 ** 2, index = -1;
    for (let i = start + 1; i < end; i++) {
      const distance = segmentDistanceSquared(points[i], points[start], points[end]);
      if (distance > max) { max = distance; index = i; }
    }
    if (index !== -1) { keep.add(index); stack.push([start, index], [index, end]); }
  }
  const result = [...keep].sort((a, b) => a - b).map(i => points[i].map(n => +n.toFixed(5)));
  return result.length >= 4 ? result : points.map(p => p.map(n => +n.toFixed(5)));
}

const areas = rows.map(row => ({
  id: row.nta2020, name: row.ntaname, borough: row.boroname,
  residential: row.ntatype === '0',
  polygons: row.the_geom.coordinates.map(polygon => polygon.map(simplify))
}));
const out = new URL('../p/nyc-neighborhood-guesser/data.js', import.meta.url);
await fs.writeFile(out, `// NYC DCP 2020 NTAs, via NYC Open Data (9nt8-h7nd).\n// Simplified to ~3m and rounded to five decimal places. See README.md.\nwindow.NYC_AREAS = ${JSON.stringify(areas)};\n`);
console.log(`Saved ${areas.length} areas; ${areas.filter(a => a.residential).length} playable neighborhoods.`);
