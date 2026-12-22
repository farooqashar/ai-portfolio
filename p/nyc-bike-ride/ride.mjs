// Coordinates are local metres: +x east, +z south, angle 0 points north.
export const ORIGIN = [-73.9896, 40.7411];
export const project = ([lon, lat]) => [(lon - ORIGIN[0]) * 84350, (ORIGIN[1] - lat) * 111320];
export const unproject = (x, z) => [x / 84350 + ORIGIN[0], ORIGIN[1] - z / 111320];
export const STARTS = {
  flatiron: { point: [-73.99042, 40.73995], street: 'Broadway', label: 'Flatiron District' },
  village: { point: [-73.99735, 40.73055], street: 'Washington Square South', label: 'Greenwich Village' },
  bryant: { point: [-73.98445, 40.75263], street: 'West 40th Street', label: 'Bryant Park' },
};

export function inRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

export function onSegment(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  const px = a[0] + dx * t, pz = a[1] + dz * t;
  return { x: px, z: pz, distance: Math.hypot(x - px, z - pz), angle: Math.atan2(dx, -dz) };
}

export function nearestRoad(x, z, roads, name = '') {
  let best = { distance: Infinity };
  for (const [street, width, kind, points] of roads) {
    if (name && street !== name) continue;
    for (let i = 1; i < points.length; i++) {
      const hit = onSegment(x, z, points[i - 1], points[i]);
      if (hit.distance < best.distance) best = { ...hit, street, width, kind };
    }
  }
  return best;
}

export function createCollision(buildings, bounds) {
  const grid = new Map(), cell = 60;
  for (const [, ...rings] of buildings) {
    const outer = rings[0];
    const xs = outer.map(p => p[0]), zs = outer.map(p => p[1]);
    const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), rings };
    for (let x = Math.floor(box.minX / cell); x <= Math.floor(box.maxX / cell); x++) {
      for (let z = Math.floor(box.minZ / cell); z <= Math.floor(box.maxZ / cell); z++) {
        const key = `${x},${z}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(box);
      }
    }
  }
  return (x, z) => {
    if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) return 'edge';
    // Keep the small western sliver of Hudson River out of the riding area.
    const [lon, lat] = unproject(x, z);
    const shore = -74.010 + Math.max(0, lat - 40.738) * .42;
    if (lon < shore) return 'edge';
    for (const b of grid.get(`${Math.floor(x / cell)},${Math.floor(z / cell)}`) || []) {
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (inRing(x, z, b.rings[0]) && !b.rings.slice(1).some(h => inRing(x, z, h))) return 'building';
    }
    return false;
  };
}

export function createRide() {
  return { x: 0, z: 0, angle: 0, speed: 0, distance: 0, elapsed: 0, steering: 0, running: false };
}

// Retract the trailing camera before a footprint can intersect its view of the bike.
export function followCameraDistance(ride, collision) {
  const sin = Math.sin(ride.angle), cos = Math.cos(ride.angle);
  for (let distance = .25; distance <= 7; distance += .25) {
    if (collision(ride.x - sin * distance, ride.z + cos * distance)) return Math.max(.05, distance - .5);
  }
  return 7;
}

export function stepRide(ride, input, delta, collision) {
  if (!ride.running) return false;
  // Substeps keep collisions and steering stable at low frame rates.
  let hit = false;
  const steps = Math.ceil(Math.min(delta, .1) / .012);
  const dt = Math.min(delta, .1) / Math.max(1, steps);
  for (let i = 0; i < steps; i++) {
    const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    ride.steering += (steer - ride.steering) * Math.min(1, dt * 8);
    ride.angle += ride.steering * (ride.speed > .5 ? .9 : 1.3) * dt;
    const force = (input.pedal ? 4.4 : 0) - .55 - ride.speed * ride.speed * .037 - (input.brake ? 14 : 0);
    ride.speed = Math.max(0, Math.min(9, ride.speed + force * dt));
    const dx = Math.sin(ride.angle) * ride.speed * dt, dz = -Math.cos(ride.angle) * ride.speed * dt;
    const wall = collision(ride.x + dx, ride.z + dz);
    if (!wall) {
      ride.x += dx; ride.z += dz;
      ride.distance += Math.hypot(dx, dz);
    } else {
      hit = wall;
      ride.speed *= .7;
    }
    ride.elapsed += dt;
  }
  return hit;
}

export function spawnRide(ride, key, roads, collision) {
  const start = STARTS[key];
  const [x, z] = project(start.point);
  const road = nearestRoad(x, z, roads, start.street);
  const hit = Number.isFinite(road.distance) ? road : nearestRoad(x, z, roads);
  let angle = hit.angle;
  // Face north along Broadway and east along the cross streets.
  if ((key === 'flatiron' && Math.cos(angle) < 0) || (key !== 'flatiron' && Math.sin(angle) < 0)) angle += Math.PI;
  let px = hit.x, pz = hit.z;
  // Older footprints and current streets sometimes disagree. Find clear tarmac.
  for (let i = 0; collision(px, pz) && i < 80; i++) {
    px = hit.x + Math.sin(angle) * i;
    pz = hit.z - Math.cos(angle) * i;
  }
  Object.assign(ride, { x: px, z: pz, angle, speed: 0, steering: 0 });
  return start;
}
