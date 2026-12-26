import { categories, tools } from './data.js';
import { filters, findTools } from './search.js';

const icons = {
  all: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  chat: '<path d="M21 11.5a8.4 8.4 0 0 1-8.8 8.1 9.4 9.4 0 0 1-3.7-.7L4 21l1.1-4A7.7 7.7 0 0 1 3 11.5a9 9 0 0 1 18 0Z"/><path d="M8 11.5h8"/>',
  code: '<path d="m8 6-6 6 6 6M16 6l6 6-6 6m-3-14-2 16"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 16-5-5L6 21"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3Z"/>',
  mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1m-7 8v3"/>',
  music: '<path d="M9 18V5l12-2v13M9 9l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/>',
  pen: '<path d="m15 5 4 4M3 21l1-5L16 4a2.8 2.8 0 0 1 4 4L8 20Z"/>',
  flask: '<path d="M9 3h6m-5 0v7l-5.5 8a2 2 0 0 0 1.6 3h11.8a2 2 0 0 0 1.6-3L14 10V3m-7 12h10"/>',
};

const byId = (id) => document.getElementById(id);
const query = byId('query');
const reset = byId('reset');
const results = byId('results');
const resultCount = byId('result-count');
const categoryNav = byId('category-links');
const categoryToggle = byId('category-toggle');
const theme = byId('theme');
const enabled = new Set();
const filterButtons = new Map();
const categoryLinks = new Map();
const categoryOrder = [{ id: 'directory', label: 'All categories', icon: 'all' }, ...categories];

function node(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = icons[name];
  return svg;
}

function markCurrentCategory() {
  const id = location.hash.slice(1);
  const current = categoryLinks.get(id)?.link.hasAttribute('href') ? id : 'directory';
  for (const [key, { link }] of categoryLinks) {
    if (key === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}

function toolRow(tool) {
  const row = node('li', 'tool-row');
  const detail = node('div', 'tool-detail');
  const star = node('span', 'tool-star', tool.starred ? '★' : '');
  star.setAttribute('aria-hidden', 'true');
  const link = node('a', 'tool-link', tool.name);
  link.href = tool.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  if (tool.starred) {
    row.classList.add('is-starred');
    link.append(node('span', 'sr-only', ' (top pick)'));
  }
  const arrow = node('span', 'external', '↗');
  arrow.setAttribute('aria-hidden', 'true');
  link.append(arrow);
  detail.append(star, link, node('span', 'tool-description', tool.description));
  row.append(detail, node('span', 'free-note', tool.free));
  return row;
}

function render() {
  const matching = findTools(tools, query.value, [...enabled]);
  const grouped = new Map(categories.map(({ id }) => [id, []]));
  for (const tool of matching) grouped.get(tool.category).push(tool);

  const sections = document.createDocumentFragment();
  for (const { id, label, icon: iconName } of categoryOrder) {
    const entries = grouped.get(id);
    const count = entries?.length ?? matching.length;
    const target = categoryLinks.get(id);
    target.count.textContent = count;
    if (entries && !count) {
      target.link.removeAttribute('href');
      target.link.setAttribute('aria-disabled', 'true');
      continue;
    }
    target.link.href = '#' + id;
    target.link.removeAttribute('aria-disabled');
    if (!entries) continue;

    const section = node('section', 'category');
    section.setAttribute('aria-labelledby', id);
    const heading = node('h2', 'category-heading');
    heading.id = id;
    heading.tabIndex = -1;
    heading.append(icon(iconName), node('span', '', label), node('span', 'section-count', count));
    const list = node('ul', 'tools');
    list.append(...entries.sort((a, b) => Number(b.starred) - Number(a.starred)).map(toolRow));
    section.append(heading, list);
    sections.append(section);
  }
  if (!matching.length) {
    const empty = node('div', 'empty');
    empty.append(node('strong', '', 'No tools match.'), node('p', '', 'Try a different search or reset your filters.'));
    sections.append(empty);
  }
  results.replaceChildren(sections);
  resultCount.textContent = matching.length === tools.length
    ? 'Showing all ' + tools.length + ' tools'
    : 'Showing ' + matching.length + ' of ' + tools.length + ' tools';
  reset.hidden = !query.value && !enabled.size;
  markCurrentCategory();
}

function setTheme(isLight) {
  document.documentElement.dataset.theme = isLight ? 'light' : 'dark';
  theme.setAttribute('aria-pressed', String(isLight));
}

try { setTheme(localStorage.getItem('free-ai-tools-theme') === 'light'); } catch {}
theme.addEventListener('click', () => {
  const isLight = document.documentElement.dataset.theme !== 'light';
  setTheme(isLight);
  try { localStorage.setItem('free-ai-tools-theme', isLight ? 'light' : 'dark'); } catch {}
});

for (const { id, label, icon: iconName } of categoryOrder) {
  const link = node('a', 'category-link');
  const count = node('span', 'nav-count');
  link.append(icon(iconName), node('span', '', label), count);
  link.addEventListener('click', (event) => {
    if (!link.hasAttribute('href') || event.defaultPrevented ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    categoryToggle.setAttribute('aria-expanded', 'false');
    const target = byId(id);
    target?.focus({ preventScroll: true });
    if (location.hash === '#' + id) {
      event.preventDefault();
      target?.scrollIntoView({ block: 'start' });
    }
  });
  categoryLinks.set(id, { link, count });
  categoryNav.append(link);
}
categoryToggle.addEventListener('click', () => {
  categoryToggle.setAttribute('aria-expanded', String(categoryToggle.getAttribute('aria-expanded') !== 'true'));
});
window.addEventListener('hashchange', markCurrentCategory);

for (const { key, label, icon: symbol, title } of filters) {
  const button = node('button', 'filter', label);
  button.type = 'button';
  button.setAttribute('aria-pressed', 'false');
  if (title) button.title = title;
  if (symbol) {
    const prefix = node('span', 'filter-icon', symbol);
    prefix.setAttribute('aria-hidden', 'true');
    button.prepend(prefix);
  }
  button.addEventListener('click', () => {
    if (enabled.has(key)) enabled.delete(key);
    else enabled.add(key);
    button.setAttribute('aria-pressed', String(enabled.has(key)));
    render();
  });
  filterButtons.set(key, button);
  byId('filters').append(button);
}

query.addEventListener('input', render);
reset.addEventListener('click', () => {
  query.value = '';
  enabled.clear();
  for (const button of filterButtons.values()) button.setAttribute('aria-pressed', 'false');
  query.focus();
  render();
});
document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.isComposing) return;
  const shortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
  const typing = event.target.isContentEditable || event.target.matches?.('input, textarea, select');
  if (shortcut || (event.key === '/' && !(typing || event.ctrlKey || event.metaKey || event.altKey))) {
    event.preventDefault();
    query.focus();
    query.select();
  }
});

byId('total').textContent = tools.length + ' tools · ' + categories.length + ' categories';
render();
const initialTarget = location.hash ? byId(location.hash.slice(1)) : null;
if (initialTarget?.matches('.category-heading')) initialTarget.scrollIntoView();
