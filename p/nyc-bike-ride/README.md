# Side Street — NYC

An original, static 3D bike ride inspired by the idea of [Bike NYC](https://bikenyc.netlify.app/), not its code or assets. A warm, low-poly Manhattan slice with real street geometry and extruded building footprints, from Washington Square to Bryant Park. Approximately 3 × 3.7 km; this is not all of NYC.

## Run

From the repository root, `python3 -m http.server 8080`, then open `http://localhost:8080/p/nyc-bike-ride/`. No build step, package installation, API key or backend. Serve over HTTP rather than opening the file directly. Requires JavaScript and WebGL.

Hold W / ↑ to pedal; A / D or ← / → to steer; S / ↓ to brake. Space pauses, C changes camera, L changes light, R returns to the selected starting point. The UI includes the same actions and touch controls. Buildings block movement, and the map is bounded. Recenter preserves the ride's accumulated distance. Changing tabs or opening a dialog pauses the ride.

## Files and dependencies

- `city.json`: bundled local-metre geographic extract, 11,651 footprints and 1,893 street segments. Coordinates use the local projection in `ride.mjs`. Park boundaries are hand-simplified. Trees and crossings are illustrative, not surveys.
- `world.mjs`: original Three.js rendering, chunked building meshes, procedural windows, instanced crosswalks and trees.
- `ride.mjs`: projection, spawn placement, spatial collision grid, frame-independent cycling physics.
- `app.js`, `style.css`, `index.html`: interface and input handling.
- `three.module.min.js`: **Three.js 0.160.1**, vendored from `https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.min.js`; MIT notice in `THREE-LICENSE.txt`. No runtime CDN dependency for rendering.

Google Fonts are a progressive enhancement with local font fallbacks. The portfolio feedback widget is the only other external UI request. The city itself makes no live map API calls. All geometry and game files stay in this project directory.

The renderer reduces its 3D buffer resolution on slow frames and software renderers without lowering DOM text quality. Chrome in this session uses SwiftShader: measured Blue Hour motion was about 14 FPS on desktop and 20 FPS in phone emulation. Hardware-accelerated browsers and physical phones have not been measured; software-rendered motion is playable but choppy.

## Data and attribution

Retrieved December 22, 2026:

- **Buildings:** [NYC Open Data / OTI Building Footprints](https://data.cityofnewyork.us/Housing-Development/Building-Footprints/5zhs-2jue). `the_geom` and `height_roof`; roof heights converted from feet to metres. [NYC Open Data terms](https://opendata.cityofnewyork.us/overview/#termsofuse) apply. The source is not a live inventory; buildings may differ from today's city.
- **Streets:** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The bundled adapted street database is available in `city.json` under ODbL; the preparation script documents the projection and transformations. Building data retains its separate source terms. Source attribution is also visible in the site's credits.

To refresh: `python3 p/nyc-bike-ride/prepare-data.py --download`. Python standard library only. Downloads the bounding-box extracts from NYC Open Data and a public Overpass instance; then rounds coordinates, removes tiny footprints, and writes `city.json`. Raw `*-source.json` downloads are ignored by git. Public Overpass instances can be temporarily unavailable; retry later or change its endpoint. Without `--download`, the script rebuilds from the local raw extracts.

## Checks

`node --test p/nyc-bike-ride/test.mjs` verifies projection, geographic collision holes/boundaries, low-frame-rate physics, stopping, pausing and all real-data starting points. The repo's normal project and gallery checks apply too.
