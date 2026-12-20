/* Shared, dependency-free map and distance math; also exercised by the Node tests. */
(() => {
  const COS_LAT = Math.cos(40.7 * Math.PI / 180);
  const MILES_PER_DEGREE = 69.0934;
  const project = ([lon, lat]) => [(lon + 74) * COS_LAT * 1000, (40.9 - lat) * 1000];
  const unproject = ([x, y]) => [x / (COS_LAT * 1000) - 74, 40.9 - y / 1000];

  function inRing([x, y], ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function contains(point, polygons) {
    return polygons.some(rings => inRing(point, rings[0]) && !rings.slice(1).some(ring => inRing(point, ring)));
  }

  function nearestPoint(point, polygons) {
    if (contains(point, polygons)) return { point, miles: 0 };
    const p = project(point);
    let minimum = Infinity, nearest;
    for (const rings of polygons) for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const a = project(ring[i - 1]), b = project(ring[i]);
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const t = dx || dy ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0;
        const q = [a[0] + dx * t, a[1] + dy * t];
        const distance = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (distance < minimum) { minimum = distance; nearest = q; }
      }
    }
    return { point: unproject(nearest), miles: minimum / 1000 * MILES_PER_DEGREE };
  }

  function bounds(areas) {
    const result = [Infinity, Infinity, -Infinity, -Infinity];
    for (const area of areas) for (const rings of area.polygons) for (const ring of rings) for (const point of ring) {
      const [x, y] = project(point);
      result[0] = Math.min(result[0], x); result[1] = Math.min(result[1], y);
      result[2] = Math.max(result[2], x); result[3] = Math.max(result[3], y);
    }
    return result;
  }

  function shuffle(items, random = Math.random) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  const score = miles => Math.round(1000 * Math.exp(-miles / 2));
  globalThis.NYCGeometry = { project, unproject, contains, nearestPoint, bounds, shuffle, score };
})();
