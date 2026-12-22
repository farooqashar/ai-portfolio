export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const REGIONS = ['Africa', 'Asia', 'Europe', 'Middle East', 'North America', 'South America', 'Oceania', 'Global / unclear'];
export const TOPICS = ['Conflict & security', 'Politics & rights', 'Diplomacy', 'Disasters & climate', 'Economy & business', 'Science & technology', 'Health & environment', 'Law & society', 'Culture & life', 'Sport'];
export function selectStories(stories, state, saved = new Set()) {
  const words = (state.q || '').toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  return stories.filter(s => (!state.month || +s.date.slice(5, 7) === +state.month)
    && (!state.region || s.regions.includes(state.region))
    && (!state.topic || s.topic === state.topic)
    && (!state.saved || saved.has(s.id))
    && words.every(word => (s.search || [s.summary, ...s.context, ...s.regions, s.topic, ...s.sources.map(x => x.name)].join(' ').toLocaleLowerCase()).includes(word)))
    .sort((a, b) => state.sort === 'oldest' ? a.date.localeCompare(b.date) || a.id.localeCompare(b.id) : b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}
export function counts(stories, key) {
  const result = {};
  for (const story of stories) for (const value of [].concat(key === 'month' ? +story.date.slice(5, 7) : story[key])) result[value] = (result[value] || 0) + 1;
  return result;
}
export function safeUrl(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; } catch { return ''; }
}
export function readState(params) {
  return {
    q: (params.get('q') || '').slice(0, 200),
    month: /^(?:[1-9]|1[0-2])$/.test(params.get('month')) ? params.get('month') : '',
    region: REGIONS.includes(params.get('region')) ? params.get('region') : '',
    topic: TOPICS.includes(params.get('topic')) ? params.get('topic') : '',
    saved: params.get('saved') === '1', sort: params.get('sort') === 'oldest' ? 'oldest' : 'newest',
  };
}

export const SAVED_KEY = 'the-year-everywhere-saved-v1';
export function toggleSaved(current, id, storage, validIds) {
  const adding = !current.has(id);
  let ids = new Set(current);
  try {
    const latest = JSON.parse(storage.getItem(SAVED_KEY) || '[]');
    if (Array.isArray(latest)) ids = new Set(latest.filter(value => validIds.has(value)));
  } catch { /* Keep this visit's state when storage is blocked or corrupt. */ }
  if (adding) ids.add(id); else ids.delete(id);
  let persisted = false;
  try { storage.setItem(SAVED_KEY, JSON.stringify([...ids])); persisted = true; } catch {
    // A readable but unwritable store is stale relative to this visit's edits.
    ids = new Set(current);
    if (adding) ids.add(id); else ids.delete(id);
  }
  return {ids, persisted};
}
