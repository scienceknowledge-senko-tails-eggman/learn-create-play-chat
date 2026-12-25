/*
 * Play Pillar — Block Battle rules
 * What it does: Runs one Block Battle board (falling pieces, turning, clearing rows, sending rows to rivals) without drawing anything.
 * Branch: pillar/play (merges to main)
 * Connects to: ./block-battle.js, ./puzzles.js
 */
import { randomFor, shuffle } from './puzzles.js';

export const COLUMNS = 10;
// After a sleeping tab wakes, a piece can travel at most one board width.
export function heldMoves(next, now, interval) {
  if (next === undefined || now < next) return null;
  const due = Math.floor((now - next) / interval) + 1;
  return { moves: Math.min(due, COLUMNS), next: next + due * interval };
}

export const VISIBLE_ROWS = 20;
// Two extra rows above the part people can see, for when the top is nearly full.
const HIDDEN_ROWS = 2;
const ROWS = VISIBLE_ROWS + HIDDEN_ROWS;
const LOCK_WAIT_MS = 500;
// Moving a landed piece gives it more time, but only this many times.
const MOST_EXTRA_WAITS = 15;
const FAST_FALL_MS = 40;
const FASTEST_LEVEL = 15;
const ROWS_PER_LEVEL = 10;
const RACE_LEVEL_MS = 30_000;
const MOST_ROWS_AT_ONCE = 8;
const ROW_POINTS = [0, 100, 300, 500, 800];
// Clearing 2, 3 or 4 rows together sends 1, 2 or 4 rows to a rival.
const ROWS_SENT = [0, 0, 1, 2, 4];
export const SENT_ROW_COLOR = 8;

// Each piece sits in a square box. Squares are [x, y] from the top left of that box.
export const PIECES = {
  I: { color: 1, box: 4, squares: [[0, 1], [1, 1], [2, 1], [3, 1]] },
  O: { color: 2, box: 2, squares: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  T: { color: 3, box: 3, squares: [[1, 0], [0, 1], [1, 1], [2, 1]] },
  S: { color: 4, box: 3, squares: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  Z: { color: 5, box: 3, squares: [[0, 0], [1, 0], [1, 1], [2, 1]] },
  J: { color: 6, box: 3, squares: [[0, 0], [0, 1], [1, 1], [2, 1]] },
  L: { color: 7, box: 3, squares: [[2, 0], [0, 1], [1, 1], [2, 1]] },
};

/*
 * When a turn does not fit, the piece tries these small nudges [x, y] in order.
 * They follow the standard turning rules for falling-block games. A turn the other way uses the opposite nudges.
 */
const NUDGES_CLOCKWISE = [
  [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
];
const LONG_PIECE_NUDGES_CLOCKWISE = [
  [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
];

export function pieceSquares(kind, turns = 0) {
  const { box, squares } = PIECES[kind];
  let turned = squares;
  for (let i = 0; i < turns; i += 1) turned = turned.map(([x, y]) => [box - 1 - y, x]);
  return turned;
}

function nudgesFor(kind, from, direction) {
  const table = kind === 'I' ? LONG_PIECE_NUDGES_CLOCKWISE : NUDGES_CLOCKWISE;
  if (direction === 1) return table[from];
  return table[(from + 3) % 4].map(([x, y]) => [-x, -y]);
}

/*
 * pace is 'calm' (never speeds up), 'normal' (speeds up every 10 rows)
 * or 'race' (also speeds up every 30 seconds, so a match always ends).
 */
export function createBlockBattle(seed, pace = 'normal') {
  const nextRandom = randomFor(seed);
  // A second list of random numbers, so rows from rivals never change which pieces come next.
  const gapRandom = randomFor([...seed].reverse().join(''));
  let cells = new Array(COLUMNS * ROWS).fill(0);
  let events = [];
  let piece;
  let kept = null;
  let canKeep = true;
  let fallTime = 0;
  let landedTime = 0;
  let extraWaits = 0;
  let playTime = 0;
  let fastFall = false;
  const coming = [];
  const waitingRows = [];
  const game = { score: 0, rows: 0, level: 1, over: false };

  // All seven pieces come once, in a mixed order, before any piece comes again.
  function refill() {
    while (coming.length < 7) coming.push(...shuffle(Object.keys(PIECES), nextRandom));
  }

  function fits(candidate) {
    return pieceSquares(candidate.kind, candidate.turns).every(([x, y]) => {
      const column = candidate.x + x;
      const row = candidate.y + y;
      return column >= 0 && column < COLUMNS && row >= 0 && row < ROWS && !cells[row * COLUMNS + column];
    });
  }

  function bringIn(kind) {
    const start = { kind, turns: 0, x: Math.floor((COLUMNS - PIECES[kind].box) / 2) };
    fallTime = landedTime = extraWaits = 0;
    // Start where people can see the piece. Only a nearly full board starts it higher.
    piece = [2, 1, 0].map((y) => ({ ...start, y })).find(fits);
    if (piece) return;
    piece = { ...start, y: 0 };
    finish();
  }

  function finish() {
    if (game.over) return;
    game.over = true;
    events.push({ kind: 'over' });
  }

  function landed() {
    return !fits({ ...piece, y: piece.y + 1 });
  }

  function tryPlace(changes) {
    const candidate = { ...piece, ...changes };
    if (game.over || !fits(candidate)) return false;
    piece = candidate;
    if (landedTime && extraWaits < MOST_EXTRA_WAITS) {
      landedTime = 0;
      extraWaits += 1;
    }
    return true;
  }

  function updateLevel() {
    if (pace === 'calm') return;
    const raceLevels = pace === 'race' ? Math.floor(playTime / RACE_LEVEL_MS) : 0;
    game.level = Math.min(FASTEST_LEVEL, 1 + Math.floor(game.rows / ROWS_PER_LEVEL) + raceLevels);
  }

  function clearFullRows() {
    const full = [];
    for (let row = 0; row < ROWS; row += 1) {
      if (cells.slice(row * COLUMNS, (row + 1) * COLUMNS).every(Boolean)) full.push(row);
    }
    if (!full.length) return 0;
    const left = cells.filter((_, index) => !full.includes(Math.floor(index / COLUMNS)));
    cells = [...new Array(full.length * COLUMNS).fill(0), ...left];
    game.rows += full.length;
    game.score += ROW_POINTS[full.length] * game.level;
    events.push({ kind: 'cleared', rows: full.map((row) => row - HIDDEN_ROWS) });
    return full.length;
  }

  // Cleared rows first cancel rows that are on their way here. The rest go to a rival.
  function sendRows(count) {
    let left = count;
    while (left && waitingRows.length) {
      waitingRows.shift();
      left -= 1;
    }
    if (left) events.push({ kind: 'send', rows: left });
  }

  function addWaitingRows() {
    const arriving = waitingRows.splice(0, MOST_ROWS_AT_ONCE);
    if (!arriving.length) return;
    const lost = cells.slice(0, arriving.length * COLUMNS);
    cells = cells.slice(arriving.length * COLUMNS);
    for (const gap of arriving) {
      for (let column = 0; column < COLUMNS; column += 1) cells.push(column === gap ? 0 : SENT_ROW_COLOR);
    }
    if (lost.some(Boolean)) finish();
  }

  function lock() {
    const squares = pieceSquares(piece.kind, piece.turns);
    for (const [x, y] of squares) cells[(piece.y + y) * COLUMNS + piece.x + x] = PIECES[piece.kind].color;
    events.push({ kind: 'landed' });
    if (squares.every(([, y]) => piece.y + y < HIDDEN_ROWS)) return finish();
    const cleared = clearFullRows();
    if (cleared) sendRows(ROWS_SENT[cleared]);
    else addWaitingRows();
    updateLevel();
    canKeep = true;
    if (!game.over) {
      bringIn(coming.shift());
      refill();
    }
  }

  function fallOneRow() {
    piece = { ...piece, y: piece.y + 1 };
    fallTime = landedTime = extraWaits = 0;
    if (fastFall) game.score += 1;
  }

  refill();
  bringIn(coming.shift());
  refill();

  return Object.assign(game, {
    move: (step) => tryPlace({ x: piece.x + step }),
    /* direction is 1 for clockwise and -1 for the other way. */
    turn(direction = 1) {
      if (piece.kind === 'O') return false;
      const turns = (piece.turns + direction + 4) % 4;
      return nudgesFor(piece.kind, piece.turns, direction)
        .some(([x, y]) => tryPlace({ turns, x: piece.x + x, y: piece.y + y }));
    },
    setFastFall(enabled) { fastFall = enabled; },
    drop() {
      if (game.over) return;
      while (!landed()) {
        piece = { ...piece, y: piece.y + 1 };
        game.score += 2;
      }
      lock();
    },
    /* Puts this piece aside for later. It works once for each new piece. */
    keep() {
      if (game.over || !canKeep) return false;
      const swapped = kept;
      kept = piece.kind;
      bringIn(swapped || coming.shift());
      refill();
      canKeep = false;
      return true;
    },
    /* Moves the game forward by this many milliseconds. */
    advance(elapsed) {
      let left = elapsed;
      playTime += elapsed;
      updateLevel();
      while (left > 0 && !game.over) {
        const onGround = landed();
        const levelFallMs = 1000 * (0.8 - (game.level - 1) * 0.007) ** (game.level - 1);
        const wait = onGround ? LOCK_WAIT_MS : fastFall ? Math.min(FAST_FALL_MS, levelFallMs) : levelFallMs;
        const waited = onGround ? landedTime : fallTime;
        const step = Math.min(left, Math.max(0, wait - waited));
        left -= step;
        if (onGround) landedTime += step;
        else fallTime += step;
        if (waited + step < wait) continue;
        if (onGround) lock();
        else fallOneRow();
      }
    },
    /* Rows from a rival wait here and arrive when the next piece lands. */
    receiveRows(count) {
      const gap = Math.floor(gapRandom() * COLUMNS);
      for (let i = 0; i < count; i += 1) waitingRows.push(gap);
    },
    waitingRows: () => waitingRows.length,
    takeEvents() {
      const taken = events;
      events = [];
      return taken;
    },
    kept: () => kept,
    canKeep: () => canKeep,
    coming: () => coming.slice(0, 3),
    /* The squares where the piece would land, shown as an outline. */
    landingSquares() {
      if (game.over) return [];
      let y = piece.y;
      while (fits({ ...piece, y: y + 1 })) y += 1;
      return pieceSquares(piece.kind, piece.turns)
        .map(([squareX, squareY]) => (y + squareY - HIDDEN_ROWS) * COLUMNS + piece.x + squareX)
        .filter((index) => index >= 0);
    },
    /* The part people can see as 200 digits: 0 is empty, 1 to 8 are colours. */
    picture() {
      const shown = cells.slice(HIDDEN_ROWS * COLUMNS);
      if (!game.over) {
        for (const [x, y] of pieceSquares(piece.kind, piece.turns)) {
          const index = (piece.y + y - HIDDEN_ROWS) * COLUMNS + piece.x + x;
          if (index >= 0) shown[index] = PIECES[piece.kind].color;
        }
      }
      return shown.join('');
    },
  });
}
