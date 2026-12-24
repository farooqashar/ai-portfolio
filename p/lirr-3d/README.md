# LIRR 3D Live

Live Long Island Rail Road trains on a 3D map. Static files only: no server, no build step, no keys.

## Data

| Source | Used for |
|---|---|
| `backend-unified.mylirr.org/locations?railroad=LIRR` | Train GPS, delay, cars and crowding, stops (every 10 s) |
| `backend-unified.mylirr.org/arrivals/<code>` | Station departures and tracks |
| `api-endpoint.mta.info/.../camsys%2Flirr-alerts.json` | Service alerts (every minute) |
| `network.json` | Branches, stations and coastline, from LIRR GTFS and Census county outlines |

All three live feeds allow cross-origin requests, so the browser calls them directly. The first two are what MTA's TrainTime app uses and are not a documented public API.

Between GPS fixes a train is carried forward along its track at its reported speed, for at most 20 seconds. Trains and stations are drawn larger than life when zoomed out.

## Maintain

```sh
python3 -m http.server 8000                      # from the repo root, then open /p/lirr-3d/
node --test p/lirr-3d/test.mjs
python3 p/lirr-3d/build-data.py                  # refresh network.json after a timetable or track change
```

`three.module.min.js`, `OrbitControls.js` and `MapControls.js` are Three.js 0.160.1 (MIT, see `THREE-LICENSE.txt`).
