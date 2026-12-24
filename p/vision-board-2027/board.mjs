export const formats = {
  '9:16': { label: 'Phone wallpaper', width: 1080, height: 1920 },
  '4:5': { label: 'Poster', width: 1080, height: 1350 },
  '1:1': { label: 'Square / Instagram', width: 1080, height: 1080 },
  '16:9': { label: 'Desktop', width: 1920, height: 1080 },
};

export const themes = {
  warm: { label: 'Warm Editorial', paper: '#f4e7d3', wash: '#e5bba0', ink: '#2e392f', accent: '#923f31', card: '#fff8ea', line: '#a67760', pill: '#edd9c1', serif: true },
  midnight: { label: 'Midnight Studio', paper: '#22232c', wash: '#4c3840', ink: '#ffeed3', accent: '#f1c583', card: '#373640', line: '#ac8569', pill: '#524453', serif: true },
  scrapbook: { label: 'Soft Scrapbook', paper: '#f5e1e1', wash: '#b9c9ad', ink: '#344e45', accent: '#874960', card: '#fff6ec', line: '#998074', pill: '#e4e9d8', serif: true, tape: true },
  minimal: { label: 'Crisp Minimal', paper: '#fff', wash: '#fff', ink: '#181818', accent: '#303030', card: '#fff', line: '#575757', pill: '#efefef', serif: false },
};

export const styles = { polaroid: 'Polaroid', editorial: 'Editorial', sticker: 'Sticker / Quote' };

export const starters = [
  ['Cross a 10K finish line', 'Health', 'health'],
  ['Land a dream role', 'Career', 'starter'],
  ['Ship a side project', 'Creative', 'starter'],
  ['Learn a new language', 'Learning', 'travel'],
  ['Read 24 books', 'Learning', 'calm'],
];

const demo = [
  ['Humanitarian Mission', 'Give back on a humanitarian trip', 'Service', 'service'],
  ['Fitness & Health', 'Reach my strongest, healthiest self', 'Health', 'health'],
  ['Bucket-List Travel', 'Take the big trip we keep talking about', 'Travel', 'travel'],
  ['Umrah Pilgrimage', 'Make a peaceful spiritual journey', 'Faith', 'umrah'],
  ['Hajj Journey', 'Prepare for a once-in-a-lifetime pilgrimage', 'Faith', 'hajj'],
  ['Mental Wellbeing', 'Invest in therapy & a calmer mind', 'Wellbeing', 'calm'],
  ['Long-Term Investing', 'Hit my index fund milestone', 'Finance', 'investing'],
  ['Smart Travel Rewards', 'Optimize my financial toolkit', 'Finance', 'rewards'],
];

export const limits = { title: 60, caption: 120, category: 22, boardTitle: 52, subtitle: 80 };
export const layouts = { collage: 'Collage', grid: 'Clean Grid', scatter: 'Polaroid Scatter' };
const artKeys = new Set([...demo, ['', '', '', 'starter']].map((piece) => piece[3]));
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const number = (n, fallback) => Number.isFinite(n) ? n : fallback;
const trimmed = (value, max, fallback = '') => typeof value === 'string' ? value.slice(0, max) : fallback;
let idCount = 0;

export function boardSpace(format) {
  const { width, height } = formats[format];
  const unit = Math.min(width, height);
  return { w: width / unit, h: height / unit };
}

export function cardDimensions(card) {
  return { width: card.scale, height: card.scale * (card.style === 'sticker' ? 0.62 : 0.86) };
}

export function cardBounds(card) {
  const { width, height } = cardDimensions(card);
  const rad = card.rotation * Math.PI / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  return { width: width * cos + height * sin, height: width * sin + height * cos };
}

export function fitCard(card, format) {
  const { w, h } = boardSpace(format);
  const bounds = cardBounds(card);
  const shrink = Math.min(1, w / bounds.width, h / bounds.height);
  const dx = bounds.width * shrink / (2 * w);
  const dy = bounds.height * shrink / (2 * h);
  return { ...card, scale: card.scale * shrink, x: clamp(card.x, dx, 1 - dx), y: clamp(card.y, dy, 1 - dy) };
}

export function makeCard(fields = {}) {
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `card-${Date.now()}-${++idCount}`,
    title: '', caption: '', category: '', style: 'polaroid', art: 'starter', photo: '',
    x: 0.5, y: 0.52, scale: 0.34, rotation: 0, ...fields,
  };
}

export function arrange(cards, format, preset) {
  if (!cards.length) return [];
  const { w, h } = boardSpace(format);
  const left = 0.065;
  const top = 0.30;
  const areaWidth = w - 2 * left;
  const areaHeight = h - top - 0.075;
  let best;
  for (let cols = 1; cols <= cards.length; cols++) {
    const rows = Math.ceil(cards.length / cols);
    const cellWidth = areaWidth / cols;
    const cellHeight = areaHeight / rows;
    const size = Math.min(cellWidth, cellHeight / 0.86);
    if (!best || size > best.size) best = { cols, rows, cellWidth, cellHeight, size };
  }
  const { cols, rows, cellWidth, cellHeight, size } = best;
  const stepX = Math.min(cellWidth, size * 1.18);
  const stepY = Math.min(cellHeight, size * 1.04);
  return cards.map((card, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const count = Math.min(cols, cards.length - row * cols);
    const tilt = [-6, 5, -3, 7, -7, 3, -5, 5][i % 8];
    const style = preset === 'scatter' && card.style !== 'sticker' ? 'polaroid' : card.style;
    const rotation = preset === 'grid' ? 0 : preset === 'scatter' ? tilt * 1.55 : tilt;
    const scale = Math.min(size * (preset === 'grid' ? 0.88 : 0.96 - (i % 3) * 0.035), 0.69);
    const bounds = cardBounds({ ...card, scale, rotation, style });
    const safeScale = scale * Math.min(1, stepX * 0.98 / bounds.width, stepY * 0.98 / bounds.height);
    const offset = preset === 'grid' ? 0 : (i % 2 ? 1 : -1) * Math.min(stepY * 0.045, 0.018);
    const centerY = top + (areaHeight - rows * stepY) * 0.36 + (row + 0.5) * stepY + offset;
    return fitCard({
      ...card, style, rotation, scale: safeScale,
      x: (w / 2 + (col - (count - 1) / 2) * stepX) / w, y: centerY / h,
    }, format);
  });
}

export function newBoard(withDemo = true) {
  const board = {
    title: '2027 Vision Board', subtitle: "Moments I'm building toward", format: '9:16', theme: 'warm', cards: [],
  };
  if (withDemo) {
    const cards = demo.map(([title, caption, category, art], i) => makeCard({
      title, caption, category, art, style: i % 3 === 1 ? 'editorial' : 'polaroid',
    }));
    board.cards = arrange(cards, board.format, 'collage');
  }
  return board;
}

export function addCard(board, fields) {
  const card = fitCard(makeCard(fields), board.format);
  return { ...board, cards: [...board.cards, card] };
}

export function updateCard(board, id, fields) {
  return { ...board, cards: board.cards.map((card) => card.id === id ? fitCard({ ...card, ...fields, id }, board.format) : card) };
}

export function removeCard(board, id) {
  return { ...board, cards: board.cards.filter((card) => card.id !== id) };
}

export function duplicateCard(board, id) {
  const card = board.cards.find((item) => item.id === id);
  if (!card) return board;
  const { id: original, ...fields } = card;
  const dx = 0.035;
  const dy = 0.03;
  const next = addCard(board, { ...fields, x: card.x + dx, y: card.y + dy });
  const copy = next.cards.at(-1);
  return copy.x === card.x && copy.y === card.y
    ? updateCard(next, copy.id, { x: card.x - dx, y: card.y - dy })
    : next;
}

export function raiseCard(board, id) {
  const card = board.cards.find((item) => item.id === id);
  if (!card || board.cards.at(-1) === card) return board;
  return { ...board, cards: [...board.cards.filter((item) => item !== card), card] };
}

export function serialize(board) {
  return JSON.stringify({ version: 1, board });
}

export function deserialize(raw) {
  try {
    const { version, board } = JSON.parse(raw);
    if (version !== 1 || !board || !Array.isArray(board.cards)) return null;
    const fallback = newBoard(false);
    const format = Object.hasOwn(formats, board.format) ? board.format : fallback.format;
    const ids = new Set();
    const cards = board.cards.flatMap((card) => {
      if (!card || typeof card.id !== 'string' || !card.id || ids.has(card.id)) return [];
      ids.add(card.id);
      return [fitCard(makeCard({
        id: card.id,
        title: trimmed(card.title, limits.title), caption: trimmed(card.caption, limits.caption),
        category: trimmed(card.category, limits.category),
        style: Object.hasOwn(styles, card.style) ? card.style : 'polaroid',
        art: artKeys.has(card.art) ? card.art : 'starter',
        photo: typeof card.photo === 'string' && /^data:image\/(?:png|webp);base64,/.test(card.photo) ? card.photo : '',
        x: number(card.x, 0.5), y: number(card.y, 0.52),
        scale: clamp(number(card.scale, 0.34), Number.EPSILON, 0.85),
        rotation: clamp(number(card.rotation, 0), -35, 35),
      }), format)];
    });
    return {
      title: trimmed(board.title, limits.boardTitle, fallback.title),
      subtitle: trimmed(board.subtitle, limits.subtitle, fallback.subtitle),
      format, theme: Object.hasOwn(themes, board.theme) ? board.theme : fallback.theme, cards,
    };
  } catch {
    return null;
  }
}
