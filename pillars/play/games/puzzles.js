/*
 * Play Pillar — Sudoku and Solitaire puzzles
 * What it does: Makes shareable seeded puzzles and checks moves.
 * Branch: pillar/play (merges to main)
 * Connects to: ../games.js
 */
export function newSeed() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function validSeed(seed) {
  return typeof seed === 'string' && /^[0-9a-f]{12}$/.test(seed);
}

export function shuffle(array, random) {
  for (let index = array.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [array[index], array[other]] = [array[other], array[index]];
  }
  return array;
}

export function randomFor(seed) {
  let state = (Number.parseInt(seed.slice(0, 8), 16) ^ Number.parseInt(seed.slice(8), 16)) >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
export const sudokuPeers = Array.from({ length: 81 }, (_, index) => {
  const row = Math.floor(index / 9);
  const column = index % 9;
  return Array.from({ length: 81 }, (_, other) => other).filter((other) => other !== index && (
    Math.floor(other / 9) === row || other % 9 === column ||
    (Math.floor(other / 27) === Math.floor(row / 3) && Math.floor((other % 9) / 3) === Math.floor(column / 3))
  ));
});

function candidates(board, index) {
  const used = new Set(sudokuPeers[index].map((other) => board[other]));
  return digits.filter((digit) => !used.has(digit));
}

function solutionCount(board, limit = 2) {
  let next = -1;
  let options;
  for (let index = 0; index < 81; index += 1) {
    if (board[index]) continue;
    const open = candidates(board, index);
    if (!open.length) return 0;
    if (next === -1 || open.length < options.length) {
      next = index;
      options = open;
      if (open.length === 1) break;
    }
  }
  if (next === -1) return 1;
  let found = 0;
  for (const digit of options) {
    board[next] = digit;
    found += solutionCount(board, limit - found);
    if (found >= limit) break;
  }
  board[next] = 0;
  return found;
}

export function sudoku(seed) {
  const random = randomFor(seed);
  const groups = () => shuffle([0, 1, 2], random).flatMap((group) =>
    shuffle([0, 1, 2], random).map((index) => group * 3 + index));
  const rows = groups();
  const columns = groups();
  const values = shuffle([...digits], random);
  const solution = rows.flatMap((row) => columns.map((column) => values[(3 * (row % 3) + Math.floor(row / 3) + column) % 9]));
  const puzzle = [...solution];
  let removed = 0;
  for (const index of shuffle(Array.from(puzzle.keys()), random)) {
    puzzle[index] = 0;
    if (solutionCount(puzzle) !== 1) puzzle[index] = solution[index];
    else if (++removed === 44) break;
  }
  return { puzzle, solution };
}

export const suits = ['spades', 'hearts', 'clubs', 'diamonds'];
export function deal(seed) {
  const deck = shuffle(suits.flatMap((suit) => Array.from({ length: 13 }, (_, rank) =>
    ({ suit, rank: rank + 1, up: false }))), randomFor(seed));
  const columns = Array.from({ length: 7 }, (_, index) => {
    const column = deck.splice(0, index + 1);
    column.at(-1).up = true;
    return column;
  });
  return { columns, stock: deck, waste: [], foundations: suits.map(() => []), moves: 0 };
}

const isRed = (card) => card.suit === 'hearts' || card.suit === 'diamonds';

export function pile(state, position) {
  if (position.kind === 'waste') return state.waste;
  if (position.kind === 'foundation') return state.foundations[position.column];
  return state.columns[position.column];
}

export function matching(first, second) {
  return first && second && first.kind === second.kind && first.column === second.column && first.index === second.index;
}

function validCardMove(state, source, destination) {
  if (!source || !destination) return false;
  const from = pile(state, source);
  const to = pile(state, destination);
  const card = from[source.index];
  if (from === to || !card?.up || destination.kind === 'waste') return false;
  if (source.kind !== 'column' && source.index !== from.length - 1) return false;
  if (destination.kind === 'foundation') {
    return from.length === source.index + 1 && suits[destination.column] === card.suit &&
      card.rank === to.length + 1;
  }
  const last = to.at(-1);
  return !last ? card.rank === 13 : last.up && last.rank === card.rank + 1 && isRed(last) !== isRed(card);
}

export function moveCards(state, source, destination) {
  if (!validCardMove(state, source, destination)) return false;
  const from = pile(state, source);
  pile(state, destination).push(...from.splice(source.index));
  if (source.kind === 'column' && from.length) from.at(-1).up = true;
  state.moves += 1;
  return true;
}

export function drawCard(state) {
  if (state.stock.length) {
    const card = state.stock.pop();
    card.up = true;
    state.waste.push(card);
  } else if (state.waste.length) {
    state.stock = state.waste.reverse();
    state.waste = [];
  } else return false;
  state.moves += 1;
  return true;
}

const allPlaces = [
  ...suits.map((_, column) => ({ kind: 'foundation', column })),
  ...Array.from({ length: 7 }, (_, column) => ({ kind: 'column', column })),
];

function placeFor(state, source) {
  return allPlaces.find((destination) => validCardMove(state, source, destination));
}

/*
 * Suggests one move. Every suggestion brings the deal closer to its end, so following the hints
 * never goes in circles. When nothing useful is left, the answer is null.
 */
export function cardHint(state) {
  const topCards = state.columns.flatMap((stack, column) =>
    stack.length ? [{ kind: 'column', column, index: stack.length - 1 }] : []);
  const waste = { kind: 'waste', index: state.waste.length - 1 };
  if (state.waste.length) topCards.unshift(waste);
  for (const source of topCards) {
    const destination = { kind: 'foundation', column: suits.indexOf(pile(state, source)[source.index].suit) };
    if (validCardMove(state, source, destination)) return { source, destination };
  }

  // Moving part of a column only helps when it turns a card over, empties the column, or frees a card for its suit pile.
  for (const [column, stack] of state.columns.entries()) {
    const firstOpen = stack.findIndex((card) => card.up);
    for (let index = Math.max(firstOpen, 0); index < stack.length; index += 1) {
      const source = { kind: 'column', column, index };
      const destination = placeFor(state, source);
      if (!destination || (index === 0 && !pile(state, destination).length)) continue;
      const cardBelow = stack[index - 1];
      const freesCard = cardBelow && state.foundations[suits.indexOf(cardBelow.suit)].length === cardBelow.rank - 1;
      if (index === firstOpen || freesCard) return { source, destination };
    }
  }

  if (state.waste.length) {
    const destination = placeFor(state, waste);
    if (destination) return { source: waste, destination };
  }
  // Drawing only helps while one of the cards still in the stock or waste has a place to go.
  const isUseful = (card) => placeFor({ ...state, waste: [{ ...card, up: true }] }, { kind: 'waste', index: 0 });
  return [...state.stock, ...state.waste].some(isUseful) ? { draw: true } : null;
}
