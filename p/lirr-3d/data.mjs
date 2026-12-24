// Feed parsing and map geometry, kept free of the DOM and Three.js so Node can test it.

export const API = 'https://backend-unified.mylirr.org';
export const ALERTS_URL = 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/camsys%2Flirr-alerts.json';
export const HEADERS = { 'Accept-Version': '3.0' };

const ORIGIN = { lat: 40.75, lon: -73.4 };
const KM_LON = 84.3;
const KM_LAT = 111.2;
const MPH_TO_KMS = 1.609344 / 3600;
const MAX_PREDICT_S = 20;
export const STALE_S = 120;

/** Longitude/latitude to map kilometres: x points east, z points south. */
export const project = (lon, lat) => ({ x: (lon - ORIGIN.lon) * KM_LON, z: (ORIGIN.lat - lat) * KM_LAT });

export function buildSegments(routes) {
  const segments = [];
  for (const route of routes) {
    for (const line of route.lines) {
      const points = line.map(([lon, lat]) => project(lon, lat));
      for (let i = 1; i < points.length; i++) {
        segments.push({ a: points[i - 1], b: points[i], route: route.name });
      }
    }
  }
  return segments;
}

/** Closest point on the track within maxKm, preferring the train's own branch. */
export function snap(point, segments, branch, maxKm = 0.3) {
  let best = null;
  let bestScore = Infinity;
  for (const { a, b, route } of segments) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = dx * dx + dz * dz;
    if (!length) continue;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / length));
    const x = a.x + dx * t;
    const z = a.z + dz * t;
    const distance = Math.hypot(point.x - x, point.z - z);
    const score = distance + (branch && route.startsWith(branch) ? 0 : 0.06);
    if (distance <= maxKm && score < bestScore) {
      bestScore = score;
      const size = Math.sqrt(length);
      best = { x, z, tx: dx / size, tz: dz / size };
    }
  }
  return best;
}

/** Unit vector for a compass heading, or an eastward/westward guess when the feed has none. */
export function facing(train) {
  if (train.heading) {
    const r = (train.heading * Math.PI) / 180;
    return { x: Math.sin(r), z: -Math.cos(r) };
  }
  return { x: train.direction === 'W' ? -1 : 1, z: 0 };
}

/**
 * Where a train probably is now: its last GPS fix, carried forward along the
 * track at its reported speed for at most MAX_PREDICT_S seconds.
 */
export function predict(train, segments, nowSeconds) {
  let point = project(train.lon, train.lat);
  let dir = facing(train);
  const age = Math.max(0, Math.min(MAX_PREDICT_S, nowSeconds - train.seenAt));
  let left = train.heading && train.speed > 1 ? train.speed * MPH_TO_KMS * age : 0;
  let hit = snap(point, segments, train.branch);
  while (hit) {
    const sign = hit.tx * dir.x + hit.tz * dir.z < 0 ? -1 : 1;
    point = { x: hit.x, z: hit.z };
    dir = { x: hit.tx * sign, z: hit.tz * sign };
    if (left <= 0) break;
    const step = Math.min(0.05, left);
    left -= step;
    const next = { x: point.x + dir.x * step, z: point.z + dir.z * step };
    hit = snap(next, segments, train.branch);
    if (!hit) point = next;
  }
  return { x: point.x, z: point.z, dx: dir.x, dz: dir.z };
}

/** `otp` is seconds against schedule; negative means late. */
export function status(info) {
  if (info?.canceled) return { label: 'Canceled', level: 'bad', late: 0 };
  if (info?.held) return { label: 'Held', level: 'bad', late: 0 };
  if (typeof info?.otp !== 'number') return { label: 'Scheduled', level: 'none', late: 0 };
  const late = Math.round(-info.otp / 60);
  if (late >= 2) return { label: `${late} min late`, level: late >= 6 ? 'bad' : 'warn', late };
  return { label: 'On time', level: 'ok', late: 0 };
}

export function trackLabel({ track, schedTrack, trackChange }) {
  const numeric = (v) => /^\d+$/.test(v || '');
  if (track) {
    const changed = trackChange || (numeric(track) && numeric(schedTrack) && track !== schedTrack);
    return { kind: changed ? 'changed' : 'posted', text: `${changed ? 'Changed to track' : 'Track'} ${track}` };
  }
  if (schedTrack) return { kind: 'expected', text: `Expected track ${schedTrack}` };
  return { kind: 'none', text: '' };
}

export function parseTrains(payload) {
  if (!Array.isArray(payload)) throw new Error('unexpected train feed');
  return payload
    .filter((t) => t.railroad === 'LIRR' && Number.isFinite(t.location?.latitude) && Number.isFinite(t.location?.longitude))
    .map((t) => {
      const details = t.details || {};
      const stops = (details.stops || []).map((s) => ({
        code: s.code,
        time: s.act_time || s.sched_time,
        scheduled: s.sched_time,
        done: s.stop_status === 'DEPARTED',
        track: s.posted ? s.sign_track : null,
        schedTrack: s.posted ? null : s.sign_track,
        trackChange: !!s.track_change,
      }));
      return {
        id: t.train_id,
        num: t.train_num,
        branch: details.branch || '',
        direction: details.direction,
        headsign: details.headsign || 'LIRR train',
        lat: t.location.latitude,
        lon: t.location.longitude,
        speed: t.location.speed || 0,
        heading: t.location.heading || 0,
        source: t.location.source,
        seenAt: t.location.timestamp,
        status: status(t.status),
        delay: typeof t.status?.otp === 'number' ? -t.status.otp : 0,
        canceled: !!t.status?.canceled,
        cars: (t.consist?.cars || []).filter((c) => c.revenue !== false || c.locomotive).map((c) => ({
          number: c.number, loading: c.loading, locomotive: !!c.locomotive, restroom: !!c.restroom, quiet: !!c.quiet,
        })),
        fleet: t.consist?.fleet || '',
        stops,
      };
    });
}

export function parseArrivals(payload, nowSeconds, station) {
  if (!Array.isArray(payload?.arrivals)) throw new Error('unexpected station feed');
  return payload.arrivals
    .filter((a) => a.railroad === 'LIRR' && a.stop_status !== 'DEPARTED' && a.stops?.at(-1) !== station)
    .map((a) => ({
      id: a.train_id,
      num: a.train_num,
      scheduled: a.time,
      expected: a.time + Math.max(0, -(a.status?.otp || 0)),
      destination: a.stops?.at(-1) || null,
      status: status(a.status),
      track: trackLabel({ track: a.track, schedTrack: a.sched_track, trackChange: a.track_change }),
    }))
    .filter((a) => a.expected >= nowSeconds - 60)
    .sort((a, b) => a.expected - b.expected);
}

export function parseAlerts(payload, nowSeconds) {
  const english = (field) => field?.translation?.find((t) => t.language === 'en')?.text || '';
  return (payload?.entity || [])
    .map((e) => e.alert)
    .filter((a) => a && (!a.active_period?.length || a.active_period.some((p) => (p.start || 0) <= nowSeconds && (!p.end || p.end >= nowSeconds))))
    .map((a) => ({
      type: a['transit_realtime.mercury_alert']?.alert_type || 'Service alert',
      header: english(a.header_text),
      text: english(a.description_text),
    }))
    .filter((a) => a.header);
}
