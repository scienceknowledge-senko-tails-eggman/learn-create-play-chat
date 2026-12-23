/*
 * Play Pillar — Block Battle board pictures
 * What it does: Draws a Block Battle board, the small piece boxes, and the board area for one player.
 * Branch: pillar/play (merges to main)
 * Connects to: ./block-battle.js, ./block-battle-rules.js, ../games.css
 */
import { t } from '../i18n.js';
import { COLUMNS, PIECES, VISIBLE_ROWS, pieceSquares } from './block-battle-rules.js';

// Color 0 is an empty square, 1 to 7 are the pieces, and 8 is a row sent by a rival.
const COLORS = ['#191335', '#35d0f5', '#ffd34d', '#b07bff', '#4fd96f', '#ff5b6b', '#5b8bff', '#ff9f43', '#8d93aa'];
const SMALL_BOX_SQUARES = 4;
const SHARPEST_SCREEN = 2;

export function makeElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function drawSquare(context, x, y, size, color) {
  const edge = Math.max(1, size * 0.12);
  context.fillStyle = COLORS[color];
  context.fillRect(x, y, size - 1, size - 1);
  if (!color) return;
  // A light top and a dark bottom make each square look like a block.
  context.fillStyle = 'rgba(255, 255, 255, .42)';
  context.fillRect(x, y, size - 1, edge);
  context.fillStyle = 'rgba(0, 0, 0, .3)';
  context.fillRect(x, y + size - 1 - edge, size - 1, edge);
}

/* Matches the drawing size to the size on screen, and returns the size of one square. */
function fitCanvas(canvas, columns, rows) {
  const square = Math.max(4, Math.round((canvas.clientWidth / columns) * Math.min(SHARPEST_SCREEN, devicePixelRatio || 1)));
  if (canvas.width !== square * columns) Object.assign(canvas, { width: square * columns, height: square * rows });
  return square;
}

/* picture is 200 digits, landing lists the squares to outline, and flashRows were just cleared. */
export function drawBoard(canvas, picture, landing = [], flashRows = []) {
  const size = fitCanvas(canvas, COLUMNS, VISIBLE_ROWS);
  const context = canvas.getContext('2d');
  context.fillStyle = '#0c0820';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < picture.length; index += 1) {
    drawSquare(context, (index % COLUMNS) * size, Math.floor(index / COLUMNS) * size, size, Number(picture[index]));
  }
  context.strokeStyle = '#d9d2ff';
  context.lineWidth = Math.max(1, size * 0.08);
  for (const index of landing) {
    if (picture[index] !== '0') continue;
    const inset = size * 0.14;
    context.strokeRect((index % COLUMNS) * size + inset, Math.floor(index / COLUMNS) * size + inset, size - inset * 2, size - inset * 2);
  }
  context.fillStyle = 'rgba(255, 255, 255, .55)';
  for (const row of flashRows) context.fillRect(0, row * size, canvas.width, size);
}

function drawPieces(canvas, kinds, faded = false) {
  const rowsEach = 3;
  const size = fitCanvas(canvas, SMALL_BOX_SQUARES, rowsEach * (Number(canvas.dataset.pieces) || 1));
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.globalAlpha = faded ? 0.4 : 1;
  for (const [index, kind] of kinds.entries()) {
    const left = ((SMALL_BOX_SQUARES - PIECES[kind].box) / 2) * size;
    for (const [x, y] of pieceSquares(kind)) {
      drawSquare(context, left + x * size, (index * rowsEach + y + 0.5) * size, size, PIECES[kind].color);
    }
  }
  context.globalAlpha = 1;
}

const BUTTONS = [
  ['left', '←', 'Move left'],
  ['turn', '↻', 'Turn'],
  ['right', '→', 'Move right'],
  ['down', '↓', 'Move down faster'],
  ['drop', '⤓', 'Drop'],
  ['keep', '⇄', 'Keep for later'],
];

/*
 * The full area for one player on this device.
 * press(action) and release(action) run when a button is pushed and let go.
 */
export function createPlayerArea({ name, press, release }) {
  const root = makeElement('section', 'block-battle-player');
  root.setAttribute('aria-label', name);
  const title = makeElement('h3', 'block-battle-player-name', name);
  const frame = makeElement('div', 'block-battle-frame');
  const board = makeElement('canvas', 'block-battle-canvas');
  board.setAttribute('role', 'img');
  board.setAttribute('aria-label', t('Block Battle board'));
  const waiting = makeElement('div', 'block-battle-waiting');
  waiting.setAttribute('aria-hidden', 'true');
  const cover = makeElement('div', 'block-battle-cover');
  frame.append(board, waiting, cover);

  const side = makeElement('div', 'block-battle-side');
  const next = makeElement('canvas', 'block-battle-pieces');
  next.dataset.pieces = '3';
  const kept = makeElement('canvas', 'block-battle-pieces');
  for (const canvas of [next, kept]) canvas.setAttribute('aria-hidden', 'true');
  const numbers = {};
  const list = makeElement('dl', 'block-battle-numbers');
  for (const [key, label] of [['score', 'Score'], ['rows', 'Rows'], ['level', 'Level']]) {
    numbers[key] = makeElement('dd', '', '0');
    const pair = makeElement('div');
    pair.append(makeElement('dt', '', t(label)), numbers[key]);
    list.append(pair);
  }
  const nextBox = makeElement('div', 'block-battle-box');
  nextBox.append(makeElement('span', '', t('Next up')), next);
  const keptBox = makeElement('div', 'block-battle-box');
  keptBox.append(makeElement('span', '', t('Kept')), kept);
  side.append(nextBox, keptBox, list);

  const pad = makeElement('div', 'block-battle-pad');
  for (const [action, symbol, label] of BUTTONS) {
    const button = makeElement('button', 'block-battle-key', symbol);
    button.type = 'button';
    button.dataset.action = action;
    button.setAttribute('aria-label', t(label));
    button.title = t(label);
    button.addEventListener('pointerdown', (event) => {
      if (event.button) return;
      // Keep the keyboard on the board, so arrow keys still work after a click.
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      press(action);
    });
    for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(kind, () => release(action));
    // Enter, Space and screen readers click without a pointer. detail is 0 for those clicks.
    button.addEventListener('click', (event) => {
      if (event.detail) return;
      press(action);
      release(action);
    });
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    pad.append(button);
  }
  root.append(title, frame, side, pad);

  let lastDrawn = '';
  return {
    root,
    /* Draws only when something changed, so a waiting board costs no work. */
    draw(game, flashRows = []) {
      const picture = game.picture();
      const landing = game.landingSquares();
      const coming = game.coming();
      const state = [picture, landing, coming, game.kept(), game.canKeep(), game.score, game.waitingRows(), flashRows, board.clientWidth].join('|');
      if (state === lastDrawn) return;
      lastDrawn = state;
      drawBoard(board, picture, landing, flashRows);
      drawPieces(next, coming);
      drawPieces(kept, game.kept() ? [game.kept()] : [], !game.canKeep());
      for (const key of Object.keys(numbers)) numbers[key].textContent = game[key];
      waiting.style.blockSize = `${Math.min(1, game.waitingRows() / VISIBLE_ROWS) * 100}%`;
    },
    /* Shows words over the board, like "Paused". Empty words remove them. */
    showCover(words, button) {
      cover.replaceChildren();
      cover.hidden = !words && !button;
      if (words) cover.append(makeElement('strong', '', words));
      if (button) cover.append(button);
    },
  };
}

/* A small view of someone else's board in an online match. */
export function createRivalArea(name) {
  const root = makeElement('figure', 'block-battle-rival');
  const canvas = makeElement('canvas', 'block-battle-canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const caption = makeElement('figcaption');
  const person = makeElement('strong', '', name);
  const score = makeElement('span', '', '0');
  caption.append(person, score);
  root.append(canvas, caption);
  return {
    root,
    draw(board) {
      drawBoard(canvas, board.picture);
      root.dataset.out = String(board.out);
      score.textContent = board.out ? t('Out') : String(board.score);
    },
  };
}
