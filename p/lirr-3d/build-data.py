#!/usr/bin/env python3
"""Rebuild network.json from the MTA LIRR GTFS and Census county outlines. Python stdlib only."""
import csv
import io
import json
import math
from pathlib import Path
import struct
from urllib.request import urlopen
from zipfile import ZipFile

SITE = Path(__file__).resolve().parent
GTFS = 'https://rrgtfsfeeds.s3.amazonaws.com/gtfslirr.zip'
COUNTIES = 'https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_county_500k.zip'
BOUNDS = (-74.3, 40.45, -71.75, 41.3)  # west, south, east, north
KM_LON, KM_LAT = 84.3, 111.2


def km(a, b):
    return math.hypot((a[0] - b[0]) * KM_LON, (a[1] - b[1]) * KM_LAT)


def segment_km(p, a, b):
    ax, ay = (a[0] - p[0]) * KM_LON, (a[1] - p[1]) * KM_LAT
    dx, dy = (b[0] - a[0]) * KM_LON, (b[1] - a[1]) * KM_LAT
    length = dx * dx + dy * dy
    t = max(0, min(1, -(ax * dx + ay * dy) / length)) if length else 0
    return math.hypot(ax + t * dx, ay + t * dy)


def simplify(points, tolerance):
    """Douglas-Peucker, iterative so long shapes don't hit the recursion limit."""
    keep = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        worst, index = 0, None
        for i in range(first + 1, last):
            d = segment_km(points[i], points[first], points[last])
            if d > worst:
                worst, index = d, i
        if worst > tolerance:
            keep.add(index)
            stack += [(first, index), (index, last)]
    return [points[i] for i in sorted(keep)]


def rounded(points):
    return [[round(x, 5), round(y, 5)] for x, y in points]


def county_rings(archive):
    z = ZipFile(io.BytesIO(archive))
    shp = z.read(next(n for n in z.namelist() if n.endswith('.shp')))
    offset = 100
    while offset < len(shp):
        length = struct.unpack_from('>i', shp, offset + 4)[0] * 2
        body = shp[offset + 8:offset + 8 + length]
        offset += 8 + length
        if struct.unpack_from('<i', body)[0] != 5:
            continue
        parts, total = struct.unpack_from('<ii', body, 36)
        starts = list(struct.unpack_from(f'<{parts}i', body, 44)) + [total]
        for a, b in zip(starts, starts[1:]):
            yield [struct.unpack_from('<dd', body, 44 + parts * 4 + i * 16) for i in range(a, b)]


def land(archive):
    west, south, east, north = BOUNDS
    out = []
    for ring in county_rings(archive):
        xs, ys = [p[0] for p in ring], [p[1] for p in ring]
        if max(xs) < west or min(xs) > east or max(ys) < south or min(ys) > north:
            continue
        if km((min(xs), min(ys)), (max(xs), max(ys))) < 0.8:
            continue
        # A closed ring has identical ends, so simplify it in two halves.
        half = len(ring) // 2
        line = simplify(ring[:half + 1], 0.09)[:-1] + simplify(ring[half:], 0.09)
        if len(line) > 3:
            out.append(rounded(line))
    return out


def network(archive):
    z = ZipFile(io.BytesIO(archive))

    def table(name):
        return csv.DictReader(io.TextIOWrapper(z.open(name), 'utf-8-sig'))

    routes = {r['route_id']: {'name': r['route_long_name'], 'color': '#' + r['route_color'], 'lines': []}
              for r in table('routes.txt')}
    shape_route = {t['shape_id']: t['route_id'] for t in table('trips.txt')}
    shapes = {}
    for row in table('shapes.txt'):
        shapes.setdefault(row['shape_id'], []).append(
            (int(row['shape_pt_sequence']), float(row['shape_pt_lon']), float(row['shape_pt_lat'])))

    # Trips on a route share most of their track: keep only the stretches not drawn yet.
    covered = {route: set() for route in routes}
    cell = lambda p: (round(p[0] * KM_LON / 0.1), round(p[1] * KM_LAT / 0.1))
    for shape_id, rows in sorted(shapes.items(), key=lambda item: (-len(item[1]), item[0])):
        route = shape_route.get(shape_id)
        if route not in routes:
            continue
        points = [(x, y) for _, x, y in sorted(rows)]
        dense = [points[0]]
        for a, b in zip(points, points[1:]):
            steps = max(1, math.ceil(km(a, b) / 0.08))
            dense += [(a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps) for i in range(1, steps + 1)]
        runs, run, previous = [], [], None
        for p in dense:
            cx, cy = cell(p)
            drawn = any((cx + i, cy + j) in covered[route] for i in (-1, 0, 1) for j in (-1, 0, 1))
            if not drawn:
                if not run and previous:
                    run.append(previous)
                run.append(p)
            elif run:
                runs.append(run + [p])
                run = []
            previous = p
        if run:
            runs.append(run)
        covered[route].update(cell(p) for p in dense)
        routes[route]['lines'] += [rounded(simplify(r, 0.03)) for r in runs if len(r) > 2]

    stations = [{'code': s['stop_code'], 'name': s['stop_name'],
                 'lon': round(float(s['stop_lon']), 5), 'lat': round(float(s['stop_lat']), 5)}
                for s in table('stops.txt') if s['stop_code']]
    return list(routes.values()), sorted(stations, key=lambda s: s['name'])


def main():
    routes, stations = network(urlopen(GTFS, timeout=90).read())
    data = {'routes': routes, 'stations': stations, 'land': land(urlopen(COUNTIES, timeout=90).read())}
    (SITE / 'network.json').write_text(json.dumps(data, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    main()
