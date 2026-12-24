import {
  addCard, arrange, boardSpace, cardDimensions, deserialize, duplicateCard, fitCard, formats, layouts,
  limits, newBoard, raiseCard, removeCard, serialize, starters, styles, themes, updateCard,
} from './board.mjs';
import { drawBoard, exportBoard, readPhoto } from './export.js';

const $ = (id) => document.getElementById(id);
const storageKey = 'vision-board-2027.draft.v1';
const stage = $('stage');
const sheet = $('sheet');
const pieces = $('pieces');
const preview = $('preview');
const pieceList = $('piece-list');
const goalDialog = $('goal-dialog');
const buttons = new Map();
let selected = '';
let drag = null;
let frame = 0;
let savedTimer;
let generation = 0;
let board = loadDraft() ?? newBoard();

function loadDraft() {
  try {
    return deserialize(localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

function announce(message) {
  $('status').textContent = message;
}

function save() {
  if (savedTimer === undefined) return;
  clearTimeout(savedTimer);
  savedTimer = undefined;
  try {
    localStorage.setItem(storageKey, serialize(board));
  } catch {
    announce('This draft could not be saved in your browser. Download a PNG to keep it.');
  }
}

function scheduleSave() {
  clearTimeout(savedTimer);
  savedTimer = setTimeout(save, 250);
}

function renderBoard() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    drawBoard(preview, board, renderBoard);
    renderPieces();
  });
}

function apply(next) {
  board = next;
  renderBoard();
  scheduleSave();
}

function options(select, entries) {
  for (const [value, label] of entries) select.add(new Option(label, value));
}

function name(card) {
  return card.title.trim() || 'Untitled piece';
}

function renderPieces() {
  const { w, h } = boardSpace(board.format);
  const ids = new Set(board.cards.map((card) => card.id));
  for (const [id, button] of buttons) {
    if (!ids.has(id)) {
      button.remove();
      buttons.delete(id);
    }
  }
  board.cards.forEach((card, i) => {
    if (!buttons.has(card.id)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'hit';
      button.dataset.card = card.id;
      button.addEventListener('pointerdown', startDrag);
      button.addEventListener('click', () => select(card.id, true));
      button.addEventListener('keydown', nudge);
      buttons.set(card.id, button);
      pieces.append(button);
    }
    const button = buttons.get(card.id);
    const { width, height } = cardDimensions(card);
    button.setAttribute('aria-label', name(card));
    button.setAttribute('aria-pressed', card.id === selected);
    button.style.left = `${card.x * 100}%`;
    button.style.top = `${card.y * 100}%`;
    button.style.width = `${width / w * 100}%`;
    button.style.height = `${height / h * 100}%`;
    button.style.zIndex = i + 1;
    button.style.setProperty('--rotation', `${card.rotation}deg`);
  });
  $('empty').hidden = board.cards.length > 0;
  $('count').textContent = `${board.cards.length} ${board.cards.length === 1 ? 'piece' : 'pieces'}`;
}

function renderSetup() {
  $('board-title').value = board.title;
  $('board-subtitle').value = board.subtitle;
  $('theme').value = board.theme;
  const theme = themes[board.theme];
  $('theme-swatch').style.background = `linear-gradient(135deg, ${theme.paper} 50%, ${theme.accent} 50%)`;
  $('format').value = board.format;
  const { width, height } = formats[board.format];
  $('dimensions').textContent = `${board.format} · ${width} × ${height}`;
  sheet.style.setProperty('--ratio', width / height);
}

function renderPieceList() {
  pieceList.replaceChildren(new Option('Choose a piece…', ''));
  options(pieceList, [...board.cards].reverse().map((card) => [card.id, name(card)]));
  pieceList.value = selected;
  pieceList.disabled = !board.cards.length;
}

function renderInspector() {
  const card = board.cards.find((item) => item.id === selected);
  $('piece-form').hidden = !card;
  $('no-piece').hidden = Boolean(card);
  if (!card) return;
  $('piece-title').value = card.title;
  $('piece-caption').value = card.caption;
  $('piece-category').value = card.category;
  $('piece-style').value = card.style;
  $('tilt').value = card.rotation;
  $('size').value = card.scale * 100;
  $('photo').value = '';
  $('remove-photo').hidden = !card.photo;
  rangeLabels(card);
}

function rangeLabels(card) {
  $('tilt-value').textContent = `${Math.round(card.rotation)}°`;
  $('size-value').textContent = `${Math.round(card.scale * 100)}%`;
}

function select(id, raise = false) {
  const next = raise ? raiseCard(board, id) : board;
  const changed = selected !== id || next !== board;
  selected = id;
  if (next !== board) apply(next);
  if (!changed) return;
  renderPieceList();
  renderInspector();
  renderBoard();
}

function add(fields) {
  apply(addCard(board, fields));
  select(board.cards.at(-1).id);
}

function reset(withDemo) {
  const target = newBoard(withDemo);
  const content = (value) => JSON.stringify(value, (key, item) => key === 'id' ? undefined : item);
  if (content(board) !== content(target) && !window.confirm('Replace this board? The current draft will be lost.')) return;
  generation++;
  selected = '';
  apply(target);
  renderSetup();
  renderPieceList();
  renderInspector();
  announce(withDemo ? 'Demo board loaded.' : 'Blank board ready.');
}

function at(clientX, clientY) {
  const bounds = sheet.getBoundingClientRect();
  return { x: (clientX - bounds.left) / bounds.width, y: (clientY - bounds.top) / bounds.height };
}

function startDrag(event) {
  if (!event.isPrimary || event.button !== 0) return;
  const button = event.currentTarget;
  const card = board.cards.find((item) => item.id === button.dataset.card);
  const point = at(event.clientX, event.clientY);
  select(card.id, true);
  drag = { pointer: event.pointerId, id: card.id, x: card.x - point.x, y: card.y - point.y };
  button.setPointerCapture(event.pointerId);
}

function moveDrag(event) {
  if (!drag || drag.pointer !== event.pointerId) return;
  const point = at(event.clientX, event.clientY);
  apply(updateCard(board, drag.id, { x: point.x + drag.x, y: point.y + drag.y }));
}

function finishDrag(event) {
  if (!drag || drag.pointer !== event.pointerId) return;
  drag = null;
}

function nudge(event) {
  const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (!Object.hasOwn(direction, event.key)) return;
  event.preventDefault();
  const card = board.cards.find((item) => item.id === event.currentTarget.dataset.card);
  const { w, h } = boardSpace(board.format);
  const step = event.shiftKey ? 0.04 : 0.01;
  const [dx, dy] = direction[event.key];
  select(card.id, true);
  apply(updateCard(board, card.id, { x: card.x + dx * step / w, y: card.y + dy * step / h }));
}

async function upload(file, id, position = undefined) {
  if (!file) return;
  const startedAt = generation;
  try {
    const photo = await readPhoto(file);
    if (startedAt !== generation) return;
    if (!id) add({ ...position, title: 'New photo', photo });
    else {
      if (!board.cards.some((card) => card.id === id)) return;
      apply(updateCard(board, id, { photo }));
      if (selected === id) $('remove-photo').hidden = false;
    }
    announce('Photo added.');
  } catch (error) {
    if (startedAt === generation) announce(file.type.startsWith('image/') && file.size <= 30 * 1024 * 1024
      ? 'This image could not be opened. Try a different file.' : error.message);
  }
}

options($('format'), Object.entries(formats).map(([key, format]) => [key, `${format.label} (${key})`]));
options($('theme'), Object.entries(themes).map(([key, theme]) => [key, theme.label]));
options($('layout'), Object.entries(layouts));
options($('piece-style'), Object.entries(styles));

for (const [id, field] of [['board-title', 'title'], ['board-subtitle', 'subtitle']]) {
  $(id).maxLength = field === 'title' ? limits.boardTitle : limits.subtitle;
  $(id).addEventListener('input', (event) => apply({ ...board, [field]: event.target.value }));
}

for (const [id, field] of [['piece-title', 'title'], ['piece-caption', 'caption'], ['piece-category', 'category']]) {
  $(id).maxLength = limits[field];
  $(id).addEventListener('input', (event) => {
    apply(updateCard(board, selected, { [field]: event.target.value }));
    if (field === 'title') pieceList.selectedOptions[0].textContent = name(board.cards.find((card) => card.id === selected));
  });
}

$('format').addEventListener('change', (event) => {
  const format = event.target.value;
  apply({ ...board, format, cards: board.cards.map((card) => fitCard(card, format)) });
  renderSetup();
  renderInspector();
});
$('theme').addEventListener('change', (event) => {
  apply({ ...board, theme: event.target.value });
  renderSetup();
});
$('layout').addEventListener('change', (event) => {
  const preset = event.target.value;
  apply({ ...board, cards: arrange(board.cards, board.format, preset) });
  event.target.value = '';
  renderInspector();
  announce(board.cards.length ? `${layouts[preset]} applied.` : 'Add a piece to use layouts.');
});
pieceList.addEventListener('change', (event) => select(event.target.value, true));
$('piece-style').addEventListener('change', (event) => {
  apply(updateCard(board, selected, { style: event.target.value }));
  renderInspector();
});
for (const [id, field, divisor] of [['tilt', 'rotation', 1], ['size', 'scale', 100]]) {
  $(id).addEventListener('input', (event) => {
    apply(updateCard(board, selected, { [field]: event.target.valueAsNumber / divisor }));
    rangeLabels(board.cards.find((card) => card.id === selected));
  });
}
$('photo').addEventListener('change', (event) => {
  upload(event.target.files[0], selected);
  event.target.value = '';
});
$('remove-photo').addEventListener('click', () => {
  apply(updateCard(board, selected, { photo: '' }));
  $('photo').focus();
  $('remove-photo').hidden = true;
  announce('Photo removed.');
});
$('duplicate').addEventListener('click', () => {
  apply(duplicateCard(board, selected));
  select(board.cards.at(-1).id);
  announce('Piece duplicated.');
});
$('delete').addEventListener('click', () => {
  apply(removeCard(board, selected));
  select('');
  (board.cards.length ? pieceList : $('add-goal')).focus();
  announce('Piece deleted.');
});

pieces.addEventListener('pointermove', moveDrag);
pieces.addEventListener('lostpointercapture', finishDrag);
stage.addEventListener('pointerdown', (event) => {
  if (event.isPrimary && !event.target.closest('.hit')) select('');
});
stage.addEventListener('dragover', (event) => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
  stage.classList.add('drag-over');
});
stage.addEventListener('dragleave', (event) => {
  if (!stage.contains(event.relatedTarget)) stage.classList.remove('drag-over');
});
stage.addEventListener('drop', (event) => {
  event.preventDefault();
  stage.classList.remove('drag-over');
  const files = Array.from(event.dataTransfer.files);
  const position = at(event.clientX, event.clientY);
  upload(files.find((file) => file.type.startsWith('image/')) ?? files[0], '', position);
});

$('add-goal').addEventListener('click', () => {
  $('custom-goal').value = '';
  goalDialog.showModal();
});
$('close-goal').addEventListener('click', () => goalDialog.close());
$('custom-goal').maxLength = limits.title;
$('goal-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const goal = $('custom-goal').value.trim();
  if (!goal) return $('custom-goal').focus();
  add({ title: goal, category: 'Goal' });
  goalDialog.close();
  $('piece-title').focus({ preventScroll: true });
  announce('Goal added.');
});
for (const [title, category, art] of starters) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = title;
  button.addEventListener('click', () => {
    add({ title, category, art });
    goalDialog.close();
    $('piece-title').focus({ preventScroll: true });
    announce('Starter goal added.');
  });
  $('starters').append(button);
}
$('add-quote').addEventListener('click', () => {
  add({ title: 'Make time for what matters', style: 'sticker', category: '2027' });
  $('piece-title').focus();
  $('piece-title').select();
  announce('Sticker added.');
});
$('demo').addEventListener('click', () => reset(true));
$('blank').addEventListener('click', () => reset(false));
$('export').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  announce('Preparing your PNG…');
  try {
    await exportBoard(board);
    announce('PNG downloaded.');
  } catch {
    announce('Could not create your PNG. Please try again.');
  } finally {
    button.disabled = false;
  }
});

window.addEventListener('pagehide', save);
renderSetup();
renderPieceList();
renderInspector();
renderBoard();
