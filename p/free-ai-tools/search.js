import { categories } from './data.js';

export const filters = [
  { key: 'starred', label: 'Top picks', icon: '★' },
  { key: 'freeForever', label: 'Free forever', title: 'Free access without an expiring trial; hosted terms may change.' },
  { key: 'noSignup', label: 'No signup' },
  { key: 'openSource', label: 'Open source', title: 'The tool or its core is open source; model weights can have different terms.' },
  { key: 'local', label: 'Runs on your laptop', title: 'Can run on your own hardware; check model, memory and GPU requirements.' },
];

const labels = new Map(categories.map(({ id, label }) => [id, label]));

function normalize(value) {
  return value.toLowerCase().normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\p{Dash_Punctuation}+/gu, ' ');
}

export function findTools(tools, query, enabled) {
  const terms = normalize(query).split(/[\s"]+/).filter(Boolean);
  return tools.filter((tool) => {
    if (!enabled.every((key) => tool[key] === true)) return false;
    if (!terms.length) return true;
    const tags = filters.filter(({ key }) => tool[key]).map(({ label }) => label);
    const searchable = normalize([tool.name, tool.description, tool.free, labels.get(tool.category), ...tags].join(' '));
    return terms.every((term) => searchable.includes(term));
  });
}
