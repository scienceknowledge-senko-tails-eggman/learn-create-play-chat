/*
 * Play Pillar — Games Room (Chess, Block Battle, Color Clash, Sudoku, Solitaire)
 * What it does: Runs local and shared tabletop games with calm controls,
 * built-in hints, and optional AI opponent moves.
 * Branch: pillar/play (merges to main)
 * Connects to: ./games/chess-engine.js, ./games/chess-ai.js, ./games/puzzles.js, ./games/block-battle.js, ./games/color-clash.js
 */

import { t } from './i18n.js';
import { Chess } from './games/chess-engine.js';
import { computerMove } from './games/chess-ai.js';
import { newSeed, validSeed, sudoku, sudokuPeers, deal, suits, pile, matching,
  moveCards, drawCard, cardHint } from './games/puzzles.js';
import { blockBattleController } from './games/block-battle.js';
import { colorClashController } from './games/color-clash.js';

const get = (id) => document.getElementById(id);
const board = get('game-board');
const depth = get('game-3d');
const table = get('tabletop');
if (depth) {
  try { depth.checked = localStorage.getItem('lcpc:games:3d') !== 'off'; } catch { /* Use the shown setting. */ }
  board.classList.toggle('board-depth',depth.checked);
  depth.addEventListener('change', () => {
    board.classList.toggle('board-depth',depth.checked);
    try { localStorage.setItem('lcpc:games:3d', depth.checked ? 'on' : 'off'); } catch { /* This view still updates. */ }
  });
}
const status = get('game-status');
const mode = get('play-mode');
const undo = get('undo');
const hint = get('hint');
const share = get('share-game');
const restart = get('new-game');
// These games have their own play area instead of the shared board.
const ownStages = { 'block-battle': get('block-battle'), 'color-clash': get('color-clash') };
const shareField = get('share-field');
const shareUrl = get('game-url');
const shareStatus = get('share-status');
const heading = get('game-title');
const instructions = get('game-instructions');
// The place tiles above the page list the same games, so both rows show which game is open.
const links = [...document.querySelectorAll('.game-link, .place-row a')];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, className, onClick) {
  const node = element('button', className, label);
  node.type = 'button';
  if (onClick) node.addEventListener('click', onClick);
  return node;
}

function announce(message, fields) {
  status.textContent = t(message, fields);
}

function pressed(button, selected) {
  button.setAttribute('aria-pressed', String(Boolean(selected)));
}

function focusAt(index) {
  board.querySelector('[data-cell="' + index + '"]')?.focus({ preventScroll: true });
}

function boardFocus(event, index, size, onSelect, canSelect = () => true) {
  const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -size, ArrowDown: size };
  const offset = offsets[event.key];
  if (!offset) return;
  event.preventDefault();
  for (let next = index + offset; next >= 0 && next < size * size; next += offset) {
    if (Math.abs(offset) === 1 && Math.floor(index / size) !== Math.floor(next / size)) return;
    if (!canSelect(next)) continue;
    onSelect(next);
    focusAt(next);
    return;
  }
}

function configureActions({ canUndo = false, canHint = false, canShare = true, canRestart = true,
  shareLabel = 'Share game link' } = {}) {
  undo.hidden = !canUndo;
  hint.hidden = !canHint;
  share.hidden = !canShare;
  restart.hidden = !canRestart;
  share.textContent = t(shareLabel);
}

const coordinates = Array.from({ length: 64 }, (_, index) => 'abcdefgh'[index % 8] + (8 - Math.floor(index / 8)));
const chessPieces = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
const chessGlyphs = { w: { p:'♙', n:'♘', b:'♗', r:'♖', q:'♕', k:'♔' }, b:{ p:'♟', n:'♞', b:'♝', r:'♜', q:'♛', k:'♚' } };
const colors = { w: 'White', b: 'Black' };

function chessController(code) {
  let game = new Chess();
  let playMode = 'computer';
  let selected = null;
  let cursor = 52;
  let handedOff = false;
  let thinking = false;
  let generation = 0;
  let promotion = 'q';
  if (code === 'start') playMode = 'remote';
  else if (code) {
    try {
      const moves = code.split('.');
      if (moves.length > 400 || moves.some((move) => !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move))) throw new Error();
      for (const move of moves) game.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
      playMode = 'remote';
    } catch {
      game = new Chess();
    }
  }

  const instance = {
    modes: { computer: 'Play against the computer', local: 'Two players on this device', remote: 'Share turns by link' },
    mode: () => playMode,
    instructions: () => playMode === 'remote' ? 'Play one move, then send the updated turn link to your friend.'
      : 'Select a piece and its destination. Use the arrow keys to move around the board.',
    changed(value) {
      generation += 1;
      thinking = handedOff = false;
      playMode = value;
      game = new Chess();
      selected = null;
      instance.render();
    },
    undo() {
      generation += 1;
      if (game.undo() && playMode === 'computer' && game.turn() === 'b') game.undo();
      thinking = false;
      selected = null;
      instance.render();
    },
    hint() {},
    share() {
      const moves = game.history({ verbose: true }).map(({ from, to, promotion }) => from + to + (promotion || ''));
      return 'chess' + (moves.length ? '=' + moves.join('.') : '=start');
    },
    render(focus = false) {
      if (active !== instance) return;
      const legal = selected ? game.moves({ square: selected, verbose: true }) : [];
      const chessboard = element('div', 'chess-board');
      chessboard.dir = 'ltr';
      chessboard.setAttribute('role', 'group');
      chessboard.setAttribute('aria-label', t('Chess board'));
      const last = game.history({ verbose: true }).at(-1);
      for (const [index, square] of coordinates.entries()) {
        const piece = game.get(square);
        const dark = (Math.floor(index / 8) + index % 8) % 2;
        const cell = button(piece ? chessGlyphs[piece.color][piece.type] : '', 'chess-cell', () => choose(index));
        cell.dataset.cell = index;
        cell.dataset.square = square;
        if (piece) cell.dataset.piece = piece.color + piece.type;
        cell.dataset.dark = dark;
        cell.dataset.last = String(last?.to === square || last?.from === square);
        cell.dataset.legal = String(legal.some((move) => move.to === square));
        cell.tabIndex = index === cursor ? 0 : -1;
        cell.setAttribute('aria-label', piece ? t('{square}, {color} {piece}', {
          square, color: t(colors[piece.color]), piece: t(chessPieces[piece.type]),
        }) : square);
        pressed(cell, selected === square);
        cell.addEventListener('keydown', (event) => boardFocus(event, index, 8, moveFocus));
        chessboard.append(cell);
      }
      board.replaceChildren(chessboard);
      if (legal.some((move) => move.promotion)) {
        const label = element('label', 'game-mode', t('Promote pawn to'));
        const select = element('select');
        for (const piece of ['q', 'r', 'b', 'n']) select.add(new Option(t(chessPieces[piece]), piece));
        select.value = promotion;
        select.addEventListener('change', () => { promotion = select.value; });
        label.append(select);
        board.append(label);
      }
      if (game.isCheckmate()) announce('Checkmate. {color} wins.', { color: t(colors[game.turn() === 'w' ? 'b' : 'w']) });
      else if (game.isDraw()) announce('The game is a draw.');
      else if (thinking) announce('The computer is thinking…');
      else if (handedOff) announce('Your move is complete. Share the turn link.');
      else announce(game.isCheck() ? '{color} to move. Check.' : '{color} to move.', { color: t(colors[game.turn()]) });
      configureActions({ canUndo: Boolean(last && playMode !== 'remote'),
        shareLabel: playMode === 'remote' ? 'Share turn link' : 'Share chess position' });
      if (focus) focusAt(cursor);
    },
  };

  function moveFocus(index) {
    board.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
    cursor = index;
    board.querySelector('[data-cell="' + index + '"]')?.setAttribute('tabindex', '0');
  }

  function choose(index) {
    if (thinking || handedOff || game.isGameOver()) return;
    cursor = index;
    const square = coordinates[index];
    const piece = game.get(square);
    if (piece?.color === game.turn()) {
      selected = selected === square ? null : square;
      instance.render(true);
      return;
    }
    if (!selected) return;
    const move = game.moves({ square: selected, verbose: true }).find((candidate) =>
      candidate.to === square && (!candidate.promotion || candidate.promotion === promotion));
    if (!move) {
      announce('Choose a marked destination or another piece.');
      return;
    }
    game.move(move);
    selected = null;
    handedOff = playMode === 'remote';
    if (playMode === 'computer' && !game.isGameOver()) {
      thinking = true;
      const run = ++generation;
      setTimeout(() => {
        if (run !== generation) return;
        const answer = computerMove(game);
        if (answer) game.move(answer);
        thinking = false;
        instance.render(board.contains(document.activeElement));
      }, 60);
    }
    instance.render(true);
  }

  return instance;
}

function sudokuController(challenge) {
  let seed = validSeed(challenge) ? challenge : newSeed();
  let { puzzle, solution } = sudoku(seed);
  let entries = [...puzzle];
  let saved = [];
  let selected = puzzle.indexOf(0);
  let player = 1;
  let playMode = 'solo';
  let assists = 0;

  const instance = {
    modes: { solo: 'Play on your own', local: 'Two players on this device', computer: 'Play with computer hints' },
    mode: () => playMode,
    instructions: () => 'Fill each row, column, and box with 1 through 9. Select a square and use the number buttons or keyboard.',
    changed(value) {
      playMode = value;
      instance.render();
    },
    reset() {
      seed = newSeed();
      ({ puzzle, solution } = sudoku(seed));
      entries = [...puzzle];
      saved = [];
      assists = 0;
      selected = puzzle.indexOf(0);
      player = 1;
      instance.render();
    },
    undo() {
      const previous = saved.pop();
      if (!previous) return;
      ({ entries, selected, player, assists } = previous);
      instance.render();
    },
    hint() {
      const wrong = entries.findIndex((value, index) => value && value !== solution[index]);
      if (wrong >= 0) {
        selected = wrong;
        instance.render(true);
        announce('Check the highlighted number before asking for another hint.');
        return;
      }
      const index = entries[selected] ? entries.indexOf(0) : selected;
      if (index < 0) return;
      selected = index;
      place(solution[index], true);
    },
    share: () => 'sudoku=' + seed,
    render(focus = false) {
      const grid = element('div', 'sudoku-board');
      grid.dir = 'ltr';
      grid.setAttribute('role', 'group');
      grid.setAttribute('aria-label', t('Sudoku board'));
      for (const [index, value] of entries.entries()) {
        const row = Math.floor(index / 9);
        const column = index % 9;
        const conflict = value && sudokuPeers[index].some((other) => entries[other] === value);
        const cell = button(value || '', 'sudoku-cell', () => select(index));
        cell.dataset.cell = index;
        cell.disabled = Boolean(puzzle[index]);
        cell.dataset.given = String(cell.disabled);
        cell.dataset.conflict = String(Boolean(conflict));
        cell.dataset.horizontal = String(row % 3 === 2 && row < 8);
        cell.dataset.vertical = String(column % 3 === 2 && column < 8);
        cell.tabIndex = index === selected ? 0 : -1;
        cell.setAttribute('aria-label', t('Row {row}, column {column}, {value}', {
          row: row + 1, column: column + 1, value: value || t('Empty'),
        }) + (puzzle[index] ? ', ' + t('Given') : conflict ? ', ' + t('Conflict') : ''));
        pressed(cell, selected === index);
        cell.addEventListener('keydown', (event) => {
          boardFocus(event, index, 9, select, (next) => !puzzle[next]);
          if (/^[1-9]$/.test(event.key) || ['Backspace', 'Delete', '0'].includes(event.key)) {
            event.preventDefault();
            place(/^[1-9]$/.test(event.key) ? Number(event.key) : 0);
          }
        });
        grid.append(cell);
      }
      const keys = element('div', 'sudoku-keys');
      const completed = entries.every((value, index) => value === solution[index]);
      for (let number = 1; number <= 9; number += 1) {
        keys.append(button(String(number), 'game-button', () => place(number)));
      }
      keys.append(button(t('Clear'), 'game-button', () => place(0)));
      board.replaceChildren(grid, keys);
      if (completed) announce('Puzzle solved! Computer hints used: {count}.', { count: assists });
      else if (entries.every(Boolean)) announce('Some numbers need another look.');
      else if (playMode === 'local') announce('Player {player} to play.', { player });
      else announce('{count} squares left.', { count: entries.filter((value) => !value).length });
      configureActions({ canUndo: saved.length > 0, canHint: playMode === 'computer' && !completed,
        shareLabel: 'Share puzzle challenge' });
      if (focus) focusAt(selected);
    },
  };

  function select(index) {
    if (puzzle[index]) return;
    selected = index;
    instance.render(true);
  }

  function place(value, assisted = false) {
    if (puzzle[selected]) {
      announce('Choose an empty or editable square.');
      return;
    }
    if (entries[selected] === value) return;
    saved.push({ entries: [...entries], selected, player, assists });
    entries[selected] = value;
    if (assisted) assists += 1;
    if (playMode === 'local') player = 3 - player;
    instance.render(true);
  }

  return instance;
}

const suitGlyphs = { spades:'♠', hearts:'♥', clubs:'♣', diamonds:'♦' };
const rankLabels = { 1:'A', 11:'J', 12:'Q', 13:'K' };
const suitLabels = { spades:'Spades', hearts:'Hearts', clubs:'Clubs', diamonds:'Diamonds' };

function solitaireController(challenge) {
  let seed = validSeed(challenge) ? challenge : newSeed();
  let cards = deal(seed);
  let previous = [];
  let selected = null;
  let player = 1;
  let playMode = 'solo';
  // The card that gets the keyboard focus after the next draw, for example "column-3-5".
  let focusTarget = null;
  const cardPlace = ({ kind, column, index }) => (kind === 'waste' ? kind : [kind, column, index].join('-'));

  const instance = {
    modes: { solo: 'Play on your own', local: 'Two players on this device', computer: 'Play with computer hints' },
    mode: () => playMode,
    instructions: () => 'Build down in alternating colors. Move cards to suit piles from Ace to King. Draw one card from the stock.',
    changed(value) { playMode = value; instance.render(); },
    reset() {
      seed = newSeed();
      cards = deal(seed);
      previous = [];
      selected = null;
      player = 1;
      instance.render();
    },
    undo() {
      const snapshot = previous.pop();
      if (!snapshot) return;
      ({ cards, player } = snapshot);
      selected = null;
      instance.render();
    },
    hint() {
      const plan = cardHint(cards);
      if (!plan) {
        announce('No move found. You can undo or start a new deal.');
        return;
      }
      act(plan);
    },
    share: () => 'solitaire=' + seed,
    render() {
      // Drawing the table again removes the button that had the focus, so keyboard players get it back below.
      const focusedCard = focusTarget || (board.contains(document.activeElement) && document.activeElement.dataset.card);
      focusTarget = null;
      const frame = element('div', 'solitaire-board');
      frame.dir = 'ltr';
      const top = element('div', 'card-piles');
      const stock = button(cards.stock.length ? String(cards.stock.length) : '↻', 'card stock', () => act({ draw: true }));
      stock.dataset.card = 'stock';
      stock.setAttribute('aria-label', t(cards.stock.length ? 'Draw a card' : 'Recycle the stock'));
      top.append(stock);
      const waste = { kind: 'waste', index: cards.waste.length - 1 };
      top.append(showCard(cards.waste.at(-1), waste, t('Waste pile')));
      top.append(element('span', 'card-gap'));
      for (const [column, suit] of suits.entries()) {
        const stack = cards.foundations[column];
        top.append(showCard(stack.at(-1), { kind: 'foundation', column, index: stack.length - 1 },
          t('{suit} foundation', { suit: t(suitLabels[suit]) }), suitGlyphs[suit]));
      }
      const columns = element('div', 'card-piles');
      for (const [column, stack] of cards.columns.entries()) {
        const lane = element('div', 'card-lane');
        if (!stack.length) lane.append(showCard(null, { kind: 'column', column, index: -1 },
          t('Empty column {column}', { column: column + 1 })));
        for (const [index, card] of stack.entries()) {
          lane.append(showCard(card, { kind: 'column', column, index }, t('Face-down card')));
        }
        columns.append(lane);
      }
      frame.append(top, columns);
      board.replaceChildren(frame);
      if (focusedCard) (frame.querySelector(`[data-card="${focusedCard}"]:enabled`) || stock).focus({ preventScroll: true });
      const remaining = 52 - cards.foundations.reduce((total, column) => total + column.length, 0);
      if (!remaining) announce('Deal completed in {count} moves.', { count: cards.moves });
      else if (playMode === 'local') announce('Player {player} to play.', { player });
      else announce('{count} cards left to place.', { count: remaining });
      configureActions({ canUndo: previous.length > 0, canHint: playMode === 'computer' && remaining > 0,
        shareLabel: 'Share deal challenge' });
    },
  };

  function showCard(card, position, empty, symbol = '') {
    const face = card?.up;
    const tile = button(face ? (rankLabels[card.rank] || card.rank) + suitGlyphs[card.suit] : symbol,
      'card', () => choose(position));
    tile.dataset.card = cardPlace(position);
    tile.setAttribute('aria-label', face ? t('{rank} of {suit}', {
      rank: rankLabels[card.rank] || card.rank, suit: t(suitLabels[card.suit]),
    }) : empty);
    if (card && !face) {
      tile.classList.add('card-back');
      tile.disabled = true;
    } else if (!card) tile.classList.add('empty-card');
    if (face && ['hearts','diamonds'].includes(card.suit)) tile.classList.add('red-card');
    pressed(tile, matching(selected, position));
    return tile;
  }

  function act(plan) {
    const snapshot = { cards: structuredClone(cards), player };
    if (!(plan.draw ? drawCard(cards) : moveCards(cards, plan.source, plan.destination))) {
      announce('That move is unavailable.');
      return false;
    }
    previous.push(snapshot);
    selected = null;
    if (playMode === 'local') player = 3 - player;
    // The focus follows a moved card to the end of its new pile.
    if (board.contains(document.activeElement) && plan.destination) {
      const { destination } = plan;
      focusTarget = cardPlace({ ...destination, index: pile(cards, destination).length - 1 });
    }
    instance.render();
    return true;
  }

  function choose(position) {
    if (selected && matching(selected, position)) selected = null;
    else if (selected && act({ source: selected, destination: position })) return;
    else {
      const card = pile(cards, position)[position.index];
      if (!card?.up) return;
      selected = position;
    }
    instance.render();
  }

  return instance;
}

const labels = { chess: 'Chess', 'block-battle': 'Block Battle', 'color-clash': 'Color Clash', sudoku: 'Sudoku', solitaire: 'Solitaire' };
const builders = {
  chess: chessController,
  'block-battle': () => blockBattleController({ stage: ownStages['block-battle'], announce, configureActions }),
  'color-clash': () => colorClashController({ stage: ownStages['color-clash'], announce, configureActions }),
  sudoku: sudokuController, 
  solitaire: solitaireController,
};
const currentGames = new Map();
let active;
let currentName;

// #web-tools shows every web game card; the other routes show only their own card.
const webToolRoutes = new Set(['web-tools', 'retroarch', 'flash', 'itch', 'roblox']);

function showWebToolCards(name) {
  for (const card of document.querySelectorAll('[data-web-tool]')) {
    card.hidden = name !== 'web-tools' && card.dataset.webTool !== name;
  }
}

// The shared board and its 3D view make room for a game with its own play area.
function showStage(name) {
  const hasOwnStage = Object.hasOwn(ownStages, name);
  for (const [game, stage] of Object.entries(ownStages)) stage.hidden = game !== name;
  board.hidden = hasOwnStage;
  depth.parentElement.hidden = hasOwnStage;
  if (hasOwnStage) table.open = false;
  table.hidden = hasOwnStage || !document.documentElement.hasAttribute('data-vercel');
}

function showRoute() {
  const [name, code] = location.hash.slice(1, 2400).split('=');
  active?.leave?.();
  const page = document.documentElement;
  const webTools = webToolRoutes.has(name);
  showWebToolCards(webTools ? name : 'web-tools');
  if (page.dataset.experience === 'games') {
    page.dataset.experienceMode = webTools ? 'web-tools' : Object.hasOwn(builders, name) ? name : 'chess';
    get('game').hidden = webTools;
    get('web-tools').hidden = !webTools;
    if (webTools) {
      get('tabletop').open = false;
      for (const link of links) {
        if (link.hash === '#' + name) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      }
      return;
    }
  }
  if (webTools && active) return;
  currentName = Object.hasOwn(builders, name) ? name : 'chess';
  showStage(currentName);
  const key = currentName + '=' + (code || '');
  if (!currentGames.has(key)) currentGames.set(key, builders[currentName](code));
  active = currentGames.get(key);
  heading.textContent = t(labels[currentName]);
  for (const link of links) {
    if (link.hash === '#' + currentName) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  mode.replaceChildren(...Object.entries(active.modes).map(([value, label]) => new Option(t(label), value)));
  mode.value = active.mode();
  instructions.textContent = t(active.instructions());
  shareField.hidden = true;
  shareStatus.textContent = '';
  active.render();
}

mode.addEventListener('change', () => {
  active.changed(mode.value);
  instructions.textContent = t(active.instructions());
  shareField.hidden = true;
});
restart.addEventListener('click', () => {
  if (active.reset) active.reset();
  else active.changed(mode.value);
  shareField.hidden = true;
});
undo.addEventListener('click', () => active.undo());
hint.addEventListener('click', () => active.hint());
share.addEventListener('click', async () => {
  const url = new URL(location.href);
  url.hash = active.share();
  shareUrl.value = url.href;
  shareField.hidden = false;
  try {
    await navigator.clipboard.writeText(url.href);
    shareStatus.textContent = t('Game link copied.');
  } catch {
    shareUrl.select();
    shareStatus.textContent = t('Copy the game link to share it.');
  }
});
document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  get('main').focus();
});
window.addEventListener('hashchange', showRoute);
showRoute();

if (document.documentElement.hasAttribute('data-vercel')) {
  let room;
  table.addEventListener('toggle', () => {
    if (!table.open) {
      room?.destroy();
      room = undefined;
      return;
    }
    import('./games-table.js').then(({createTable}) => {
      if (table.open && !room) room = createTable(get('tabletop-world'), board);
    }).catch(() => {
      get('tabletop-world').textContent = t('3D graphics are unavailable here. Use the keyboard board below.');
    });
  });
}
