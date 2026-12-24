# Travel Map Studio

Static travel-map animation editor, inspired by mult.dev, not affiliated with it. Open /p/travel-map/ from the portfolio's normal static server. No installation, API keys, build, login or backend.

## Features

- Edit up to 60 city stops: add, remove, move up/down or reverse.
- Search 108 bundled city/airport locations. Coordinates support any other place (latitude −85 to 85).
- Animate spherical great-circle paths with eased takeoff/landing, a rounded vector airplane, a bright trailing path and arrival pulses.
- Show approximate per-leg miles in the itinerary, a live mileage counter and a mileage callout at each arrival.
- Three map palettes, four transport symbols, city labels, 10–60 second route duration, landscape/portrait/square framing.
- Video speed: 1×, 1.5×, 2×, 3× or 4× for both preview and downloaded video. It speeds up the route, globe finale and closing hold together. A 20-second route plus eight-second finale plays in 14 seconds at 2×, plus a short hold. Changing speed while playing keeps your position and continues playback.
- Finish with an eight-second globe finale: zoom out and rotate once through all completed routes, including when the journey uses the flat map.
- Automatic localStorage draft and JSON journey files for moving between browsers.
- Speed is included in saved drafts and journey files; older journeys default to normal speed.
- Canvas PNG or silent video using MediaRecorder (MP4 when supported, otherwise WebM). Recording takes the selected route duration, the eight-second globe finale and a short final hold. The timeline includes both scenes; scrubbing and export use the same deterministic animation. Backgrounding cancels export.

Reduced-motion preferences suppress the finale's zoom/spin without overriding the user's saved Follow setting for the journey. Nothing autoplays.

## Presets and accuracy

MENA cities/dates come from Ashar's personal MCP get_trip(trip-17). Mexico's two cities are named in get_trip(trip-3)'s description. Snapshot retrieved December 22, 2026. No credentials, private endpoints, photo URLs or live MCP requests are shipped.

**City ordering, transport and connecting paths are illustrative and editable**, not recorded tracks or navigation directions. Distances are rounded spherical city-to-city distances in miles, not actual flight/road mileage. The total is rounded after summing unrounded legs, so independently rounded leg labels can differ slightly from the rounded total. Car/train/walk change the marker, not the geometry. Around the world is explicitly a fictional demo.

Unlike the reference product, this has no photorealistic terrain, 3D vehicle models, music, cloud sync, account system, routing engine or server-side export. WebM may need conversion for some social apps.

## Assets

- D3 7.9.0, ISC license (LICENSE-d3).
- topojson-client 3.1.0, ISC license (LICENSE-topojson).
- world.json: world-atlas 2.0.2 countries-110m.json; Natural Earth public-domain geography. [Source](https://github.com/topojson/world-atlas).
- cities.json: curated city-centre coordinates plus airport coordinates already in the flight-log project. Airport-derived locations may be near the airport, not the city centre.

All rendering assets are local. The portfolio's optional external feedback widget is the only network script.

Run tests: node --test p/travel-map/test.mjs
