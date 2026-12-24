import assert from 'node:assert/strict';
import test from 'node:test';
import { artwork } from './art.mjs';
import {
  addCard, arrange, boardSpace, cardBounds, deserialize, duplicateCard, formats, layouts,
  newBoard, raiseCard, removeCard, serialize, updateCard,
} from './board.mjs';

test('the default demo contains eight generalized goals with original art', () => {
  const { cards } = newBoard();
  assert.equal(cards.length, 8);
  assert.doesNotMatch(JSON.stringify(cards.map(({ title, caption, category }) => ({ title, caption, category }))),
    /130|lbs|150k|credit card|notion\.so|app\.notion\.com|\$\d/i);
  assert.equal(new Set(cards.map((card) => artwork(card.art))).size, 8);
  assert.ok(cards.every((card) => artwork(card.art).startsWith('data:image/svg+xml')));
  assert.deepEqual(newBoard(false).cards, []);
});

for (const format of Object.keys(formats)) {
  for (const preset of Object.keys(layouts)) {
    test(`${preset} fits entire rotated cards in ${format}`, () => {
      const board = newBoard();
      const mixed = addCard(board, { title: 'A quote', style: 'sticker' }).cards;
      const { w, h } = boardSpace(format);
      for (const cards of [[], mixed.slice(0, 1), mixed, Array.from({ length: 29 }, (_, i) => ({ ...mixed[i % mixed.length], id: String(i) }))]) {
        const arranged = arrange(cards, format, preset);
        assert.deepEqual(arranged.map(({ id }) => id), cards.map(({ id }) => id));
        for (const card of arranged) {
          const { width, height } = cardBounds(card);
          const dx = width / (2 * w);
          const dy = height / (2 * h);
          assert.ok(card.x - dx >= 0 && card.x + dx <= 1);
          assert.ok(card.y - dy >= 0 && card.y + dy <= 1);
          if (preset === 'grid') assert.equal(card.rotation, 0);
          if (preset === 'scatter' && card.style !== 'sticker') assert.equal(card.style, 'polaroid');
        }
      }
    });
  }
}

test('card helpers add, edit, duplicate, raise, and delete without mutating the board', () => {
  const blank = newBoard(false);
  const withGoal = addCard(blank, { title: 'Write a book', category: 'Creative' });
  const [card] = withGoal.cards;
  const edited = updateCard(withGoal, card.id, { caption: 'Make time to write', rotation: 10, x: -2, y: 4 });
  assert.equal(edited.cards[0].caption, 'Make time to write');
  assert.equal(edited.cards[0].rotation, 10);
  assert.ok(edited.cards[0].x > 0 && edited.cards[0].y < 1);
  assert.equal(withGoal.cards[0].caption, '');
  const doubled = duplicateCard(edited, card.id);
  const copy = doubled.cards[1];
  assert.notEqual(copy.id, card.id);
  assert.equal(copy.title, card.title);
  assert.equal(copy.caption, 'Make time to write');
  assert.notEqual(copy.x, edited.cards[0].x);
  assert.deepEqual(raiseCard(doubled, card.id).cards.map(({ id }) => id), [copy.id, card.id]);
  assert.deepEqual(removeCard(doubled, card.id).cards, [copy]);
  assert.deepEqual(removeCard(edited, card.id), blank);
  assert.deepEqual(blank.cards, []);
  assert.equal(duplicateCard(blank, 'missing'), blank);
  assert.equal(raiseCard(blank, 'missing'), blank);
  assert.deepEqual(updateCard(withGoal, 'missing', { title: 'Another goal' }), withGoal);
  assert.deepEqual(removeCard(withGoal, 'missing'), withGoal);
});

test('duplicating a bottom-right card offsets the copy inward', () => {
  const board = addCard(newBoard(false), { x: 1, y: 1, rotation: 15 });
  const [original] = board.cards;
  const [retained, copy] = duplicateCard(board, original.id).cards;
  assert.deepEqual(retained, original);
  assert.notEqual(copy.id, original.id);
  assert.ok(copy.x < original.x);
  assert.ok(copy.y < original.y);
});

test('draft storage round-trips edited and empty boards', () => {
  const board = { ...newBoard(), title: 'A new year', subtitle: '', theme: 'midnight', format: '1:1' };
  board.cards = arrange(board.cards, board.format, 'collage');
  const edited = updateCard(board, board.cards[0].id, { photo: 'data:image/webp;base64,UklGRg==' });
  assert.deepEqual(deserialize(serialize(edited)), edited);
  const blank = newBoard(false);
  assert.deepEqual(deserialize(serialize(blank)), blank);
});

test('invalid draft data falls back safely and invalid card fields are normalized', () => {
  assert.equal(deserialize(null), null);
  assert.equal(deserialize('not json'), null);
  assert.equal(deserialize('{"version":2,"board":{"cards":[]}}'), null);
  assert.equal(deserialize('{"version":1,"board":{"cards":false}}'), null);
  const card = { id: 'one', title: false, x: 200, scale: -10, rotation: 900, style: '__proto__', photo: 'https://example.com/photo.png' };
  const restored = deserialize(serialize({ cards: [null, {}, card, card], theme: 'bad', format: 'bad' }));
  assert.equal(restored.cards.length, 1);
  assert.equal(restored.cards[0].title, '');
  assert.equal(restored.cards[0].style, 'polaroid');
  assert.equal(restored.cards[0].rotation, 35);
  assert.equal(restored.cards[0].photo, '');
  assert.ok(restored.cards[0].x <= 1 && restored.cards[0].scale > 0);
  assert.equal(restored.format, '9:16');
  assert.equal(restored.theme, 'warm');
});
