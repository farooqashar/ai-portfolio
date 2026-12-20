# Long Island, Located

A plain HTML/CSS/ES-module map game. Serve the repo root with
`python3 -m http.server 8080` and open `/p/long-island-guesser/`.
No install, build, map tiles, API keys, or runtime geography requests.

## Places and scoring

Ten unique random prompts per game, selected from 30 Nassau and 50 Suffolk
villages, cities, and Census-designated places. “Towns” is colloquial here,
not limited to the 13 municipal towns. The UI discloses this distinction.
Players can practice both counties together or one at a time. Selecting an
area or New game starts a fresh game.

Distances are great-circle miles (haversine, mean Earth radius 3,958.7613 mi)
to the Census Gazetteer internal point, which is not necessarily downtown.
Points are `round(1000 * exp(-miles / 10))`; a skip earns zero and is excluded
from the average distance of actual guesses. Best completed scores are
stored separately per mode in localStorage; blocked storage does not prevent play.

## Bundled data

Public-domain U.S. Census Bureau data, vintage 2024:

- [New York place outlines, 1:500,000](https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_36_place_500k.zip)
- [County outlines, 1:500,000](https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_county_500k.zip) — Nassau (36059), Suffolk (36103)
- [New York place Gazetteer](https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_gaz_place_36.txt)

`data.mjs` holds two county outlines, 292 local place outlines, and the 80
selected prompts with official GEOIDs and internal points. Names and point
coordinates are joined by GEOID. Place county membership is checked against
the county land polygons; holes and offshore islands are retained. Coordinates
are rounded to five decimals for outline size, not reference-point scoring.

To intentionally regenerate the bundle (network required, Python stdlib only):

```sh
python3 scripts/build-long-island-map.py
```

The game itself only reads local files. The existing portfolio feedback widget
is the page's only third-party script and is not required for gameplay.

## Checks

```sh
node --test scripts/test-long-island-guesser.mjs
node scripts/check-projects.mjs
```
