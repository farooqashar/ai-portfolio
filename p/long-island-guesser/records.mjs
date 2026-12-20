const KEY = 'li-located-best-v1';
const modes = ['all', 'Nassau', 'Suffolk'];
const valid = value => Number.isInteger(value) && value >= 0 && value <= 10000;

export function readBests(storage) {
  try {
    const data = JSON.parse(storage.getItem(KEY));
    return Object.fromEntries(modes.filter(mode => valid(data?.[mode])).map(mode => [mode, data[mode]]));
  } catch { return {}; }
}

export function recordBest(storage, cached, mode, score) {
  // Re-read before writing: another tab may have completed a game since startup.
  const latest = readBests(storage);
  const merged = {};
  for (const area of modes) {
    const values = [cached[area], latest[area], area === mode ? score : undefined].filter(valid);
    if (values.length) merged[area] = Math.max(...values);
  }
  try { storage.setItem(KEY, JSON.stringify(merged)); } catch { /* Bests remain in memory when storage is unavailable. */ }
  return merged;
}
