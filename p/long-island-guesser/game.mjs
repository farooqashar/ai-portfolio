export const ROUNDS = 10;
export const project = ([lon, lat]) => [(lon + 73.84) * 520 + 18, (41.34 - lat) * 680 + 5];
export const unproject = ([x, y]) => [(x - 18) / 520 - 73.84, 41.34 - (y - 5) / 680];

export function distanceMiles(a, b) {
  const radians = n => n * Math.PI / 180;
  const [lon1, lat1] = a.map(radians);
  const [lon2, lat2] = b.map(radians);
  const h = Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2;
  return 3958.7613 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

export const scoreFor = miles => Math.round(1000 * Math.exp(-miles / 10));

export function shuffled(items, random = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export class Game {
  constructor(towns, mode = 'all', random = Math.random) {
    this.mode = mode;
    this.deck = shuffled(towns.filter(t => mode === 'all' || t.county === mode), random).slice(0, ROUNDS);
    this.index = 0;
    this.results = [];
    this.phase = 'guess';
  }
  get current() { return this.deck[this.index]; }
  get total() { return this.results.reduce((sum, r) => sum + r.score, 0); }
  get guessed() { return this.results.filter(r => r.miles !== null); }
  get average() { return this.guessed.length ? this.guessed.reduce((sum, r) => sum + r.miles, 0) / this.guessed.length : null; }
  answer(pin = null) {
    if (this.phase !== 'guess') return null;
    const miles = pin ? distanceMiles(pin, this.current.point) : null;
    const result = { town: this.current, pin, miles, score: miles === null ? 0 : scoreFor(miles) };
    this.results.push(result);
    this.phase = 'reveal';
    return result;
  }
  next() {
    if (this.phase !== 'reveal') return;
    if (this.index + 1 === this.deck.length) this.phase = 'complete';
    else { this.index++; this.phase = 'guess'; }
  }
}
