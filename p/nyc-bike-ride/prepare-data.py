"""Refresh the bundled Manhattan slice. Python stdlib only; no runtime API calls.

Sources are NYC OTI Building Footprints and OpenStreetMap via Overpass.
Run from this folder: python3 prepare-data.py --download
"""
import json
import math
import pathlib
import sys
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).parent
BBOX = (40.725, -74.009, 40.758, -73.973)
ORIGIN = (-73.9896, 40.7411)


def project(point):
    return [round((point[0] - ORIGIN[0]) * 84350, 1),
            round((ORIGIN[1] - point[1]) * 111320, 1)]


def compact_ring(points):
    result = []
    for point in points:
        p = project(point)
        if not result or math.dist(p, result[-1]) > 0.7:
            result.append(p)
    if result and math.dist(result[0], result[-1]) < 0.7:
        result.pop()
    return result


def area(points):
    return abs(sum(a[0] * b[1] - b[0] * a[1]
                   for a, b in zip(points, points[1:] + points[:1]))) / 2


def download(name, url):
    print('Downloading', name)
    with urllib.request.urlopen(url, timeout=120) as response:
        data = json.load(response)
    (ROOT / name).write_text(json.dumps(data))


if '--download' in sys.argv:
    query = urllib.parse.urlencode({
        '$where': 'within_box(the_geom,40.758,-74.009,40.725,-73.973)',
        '$limit': 20000, '$select': 'the_geom,height_roof,bin'})
    download('buildings-source.json', 'https://data.cityofnewyork.us/resource/5zhs-2jue.json?' + query)
    for kind, selector in [('roads', 'way[highway][highway~"^(primary|secondary|tertiary|residential|unclassified|living_street|pedestrian|cycleway)$"]')]:
        query = f'[out:json][timeout:90];{selector}{BBOX};out geom;'
        download(kind + '-source.json', 'https://overpass.private.coffee/api/interpreter?' + urllib.parse.urlencode({'data': query}))

buildings = []
for row in json.loads((ROOT / 'buildings-source.json').read_text()):
    for poly in row['the_geom']['coordinates']:
        rings = [compact_ring(ring) for ring in poly]
        rings = [r for r in rings if len(r) >= 3]
        if not rings or area(rings[0]) < 35:
            continue
        height = max(3, min(450, float(row.get('height_roof') or 35) * 0.3048))
        buildings.append([round(height, 1), *rings])

roads = []
for way in json.loads((ROOT / 'roads-source.json').read_text())['elements']:
    tags = way.get('tags', {})
    if tags.get('area') == 'yes' or tags.get('tunnel') == 'yes':
        continue
    kind = tags.get('highway', '')
    width = {'primary': 20, 'secondary': 16, 'tertiary': 13,
             'pedestrian': 7, 'cycleway': 3}.get(kind, 11)
    roads.append([tags.get('name', 'Manhattan'), width, kind,
                  [project([p['lon'], p['lat']]) for p in way['geometry']]])

# Deliberately simplified park outlines, hand drawn from geographic coordinates.
park_outlines = [
    ['Madison Square Park', [[-73.9897,40.7415],[-73.9872,40.7409],[-73.9862,40.7429],[-73.9885,40.7435]]],
    ['Union Square', [[-73.9912,40.7353],[-73.9902,40.7370],[-73.9880,40.7360],[-73.9891,40.7344]]],
    ['Washington Square Park', [[-73.9997,40.7321],[-73.9972,40.7334],[-73.9956,40.7308],[-73.9981,40.7299]]],
    ['Bryant Park', [[-73.9858,40.7541],[-73.9844,40.7555],[-73.9823,40.7548],[-73.9839,40.7533]]],
]
parks = [[name, compact_ring(points)] for name, points in park_outlines]

data = {'origin': ORIGIN, 'bbox': BBOX, 'buildings': buildings,
        'roads': roads, 'parks': parks}
(ROOT / 'city.json').write_text(json.dumps(data, separators=(',', ':')) + '\n')
print(f'{len(buildings)} buildings, {len(roads)} street segments, {len(parks)} parks')
