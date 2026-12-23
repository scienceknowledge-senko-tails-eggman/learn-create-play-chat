/*
 * Play Pillar — Color Clash
 * What it does: Runs the Color Clash card game against the computer, with a friend on one device, or with up to eight friends online.
 * Branch: pillar/play (merges to main)
 * Connects to: ../games.js, ./color-clash-rules.js, ./color-clash-cards.js, ../color-clash-table.js, ../color-clash-room.js, ./online-panel.js
 */
import { t } from '../i18n.js';
import { motionIsReduced } from '../motion.js';
import { playSound } from '../game-sounds.js';
import { colorClashRoom } from '../color-clash-room.js';
import { makeElement } from './block-battle-board.js';
import { COLOR_NAMES, COLOR_SHAPES, cardName, shortValue } from './color-clash-cards.js';
import { COLORS, colorOf, computerMove, createColorClash, isWild, playableCards } from './color-clash-rules.js';
import { hideOnlinePanel, showOnlinePanel, wasInvited } from './online-panel.js';
import { newSeed } from './puzzles.js';

const COMPUTER_PLAYERS = 3;
const COMPUTER_WAIT_MS = 1300;
// More time to press "Last card!" before the computer plays on.
const LAST_CARD_WAIT_MS = 4500;
// The host can move the game on when a player has been away this long.
const AWAY_MS = 30_000;

/* announce shows words in the status line, and configureActions shows the right buttons above the table. */
export function colorClashController({ stage, announce, configureActions }) {
  let playMode = wasInvited ? 'online' : 'solo';
  let shown = false;
  let game = null;
  let view = null;
  let names = [];
  // Two players share one device, so cards stay hidden until the next player is ready.
  let handIsHidden = false;
  let wildCard = null;
  let table = null;
  let tableIsLoading = false;
  let timer = 0;
  let awayTimer = 0;
  let matchJustStarted = false;

  const online = () => playMode === 'online';
  const isMyTurn = () => view?.winner === null && view.turn === view.seat && !handIsHidden && !(online() && colorClashRoom.phase !== 'playing');
  const nameOf = (seat) => (seat === view.seat && playMode !== 'local' ? t('You') : names[seat] || t('Guest'));

  // --- The parts of the page ---

  function makeButton(label, action, className = 'game-button') {
    const button = makeElement('button', className, t(label));
    button.type = 'button';
    button.addEventListener('click', action);
    return button;
  }

  const tableBox = makeElement('div', 'color-clash-table');
  const world = makeElement('div', 'color-clash-world');
  const cover = makeElement('div', 'color-clash-cover');
  tableBox.append(world, cover);
  const colorLine = makeElement('p', 'color-clash-color');
  const turnLine = makeElement('p', 'color-clash-turn');
  turnLine.setAttribute('aria-hidden', 'true');
  const playerList = makeElement('ul', 'color-clash-players');
  playerList.setAttribute('aria-label', t('Players'));
  const drawButton = makeButton('Take a card', () => move({ kind: 'draw' }));
  const keepButton = makeButton('Keep it', () => move({ kind: 'keep' }));
  const lastCardButton = makeButton('Last card!', () => move({ kind: 'sayLastCard' }), 'game-button color-clash-last');
  const awayButton = makeButton('Play on without waiting', () => colorClashRoom.skipWaitingPlayer());
  const buttons = makeElement('div', 'game-actions');
  buttons.append(drawButton, keepButton, lastCardButton, awayButton);
  const colorChoice = makeElement('fieldset', 'color-clash-choice');
  colorChoice.append(makeElement('legend', '', t('Pick a color')));
  for (const color of COLORS) {
    const button = makeButton('', () => move({ kind: 'play', card: wildCard, color }), 'color-clash-pick');
    button.dataset.color = color;
    button.textContent = `${COLOR_SHAPES[color]} ${t(COLOR_NAMES[color])}`;
    colorChoice.append(button);
  }
  colorChoice.append(makeButton('Cancel', () => chooseColorFor(null)));
  const handBox = makeElement('div', 'color-clash-hand');
  handBox.setAttribute('role', 'group');
  handBox.setAttribute('aria-label', t('Your cards'));
  stage.replaceChildren(tableBox, turnLine, colorLine, buttons, colorChoice, handBox, playerList);
  // The color choice opens only after picking a wild card, so it is not in this list.
  const playParts = [tableBox, turnLine, colorLine, buttons, handBox, playerList];

  // --- Showing the game ---

  function say(words) {
    announce(words);
    turnLine.textContent = words;
  }

  function showCover(words, button) {
    cover.replaceChildren(...[words && makeElement('p', '', words), button].filter(Boolean));
    cover.hidden = !cover.childElementCount;
  }

  function cardButton(card, playable) {
    const button = makeElement('button', 'color-clash-card');
    button.type = 'button';
    button.dataset.color = colorOf(card);
    button.dataset.card = card;
    button.setAttribute('aria-label', cardName(card));
    // Cards that do not fit stay readable, but they are marked.
    button.setAttribute('aria-disabled', String(!playable.has(card)));
    button.dataset.fits = String(!isMyTurn() || playable.has(card));
    button.append(makeElement('span', 'color-clash-shape', COLOR_SHAPES[colorOf(card)]), makeElement('strong', '', shortValue(card)));
    button.addEventListener('click', () => chooseCard(card));
    return button;
  }

  function showHand() {
    const playable = new Set(isMyTurn() ? playableCards(view) : []);
    const focused = [...handBox.children].indexOf(document.activeElement);
    handBox.replaceChildren(...(handIsHidden ? [] : view.hand.map((card) => cardButton(card, playable))));
    // Keep the keyboard in the hand after a card is played.
    if (focused >= 0) (handBox.children[Math.min(focused, handBox.childElementCount - 1)] || drawButton).focus({ preventScroll: true });
  }

  function showPlayers() {
    playerList.replaceChildren(...view.counts.map((count, seat) => {
      const words = view.left[seat] ? t('{name} left.', { name: nameOf(seat) }) : t('{name}: {count} cards', { name: nameOf(seat), count });
      const item = makeElement('li', '', words);
      if (seat === view.turn && view.winner === null) item.setAttribute('aria-current', 'true');
      if (view.saidLastCard[seat]) item.append(' ', makeElement('strong', '', t('Last card!')));
      return item;
    }));
  }

  function showButtons() {
    const mine = isMyTurn();
    const count = view.hand.length;
    drawButton.hidden = view.seat < 0 || view.winner !== null;
    drawButton.disabled = !mine || view.taken !== null;
    keepButton.hidden = !mine || view.taken === null;
    // On one shared device nobody has to say it.
    lastCardButton.hidden = playMode === 'local' || view.winner !== null || view.seat < 0 || view.saidLastCard[view.seat]
      || !(count === 1 || (count === 2 && mine));
    colorChoice.hidden = !wildCard || !mine;
    colorLine.dataset.color = view.color;
    colorLine.textContent = t('Color now: {color}', { color: `${COLOR_SHAPES[view.color]} ${t(COLOR_NAMES[view.color])}` });
  }

  function eventWords({ kind, seat, card, amount }) {
    const name = nameOf(seat);
    if (kind === 'play') return `${name}: ${cardName(card)}${isWild(card) ? ` → ${t(COLOR_NAMES[view.color])}` : ''}.`;
    if (kind === 'draw') return amount === 1 ? t('{name} took a card.', { name }) : t('{name} took {count} cards.', { name, count: amount });
    if (kind === 'forgot') return t('{name} forgot to say “Last card!”', { name });
    if (kind === 'last') return `${name}: ${t('Last card!')}`;
    return kind === 'left' ? t('{name} left.', { name }) : '';
  }

  function turnWords() {
    if (view.winner !== null) return winnerWords();
    if (handIsHidden) return t('Give the device to {name}.', { name: nameOf(view.seat) });
    if (!isMyTurn()) return t('{name} is playing.', { name: nameOf(view.turn) });
    if (view.taken !== null) return t('The card you took fits. Play it or keep it.');
    return t(playableCards(view).length ? 'Your turn. Play a card that fits, or take one.' : 'Your turn. No card fits, so take one.');
  }

  function winnerWords() {
    return view.winner === view.seat && playMode !== 'local' ? t('You won!') : t('{name} wins!', { name: nameOf(view.winner) });
  }

  function playSounds() {
    if (view.winner !== null) playSound(view.winner === view.seat ? 'win' : 'info');
    else if (view.events.some((event) => event.kind === 'draw' && event.amount > 1)) playSound('try');
    else if (view.events.length) playSound(isMyTurn() ? 'good' : 'slide');
  }

  function drawTable(isNews) {
    table?.draw({ view, nameOf, handIsHidden, isNews });
  }

  /* isNews is true when somebody just made a move. */
  function show(isNews = false) {
    if (!shown || !view) return;
    if (!isMyTurn()) wildCard = null;
    showHand();
    showPlayers();
    showButtons();
    drawTable(isNews);
    say([...view.events.map(eventWords), turnWords()].filter(Boolean).join(' '));
    if (isNews) playSounds();
    if (view.winner !== null) showCover(winnerWords(), online() ? null : makeButton('Play again', start));
    else if (handIsHidden) showCover(t('Give the device to {name}.', { name: nameOf(view.seat) }), makeButton('I am ready', showNextHand));
    else showCover('');
    waitForAwayPlayer();
  }

  async function openTable() {
    if (table || tableIsLoading) return;
    tableIsLoading = true;
    try {
      const { createCardTable } = await import('../color-clash-table.js');
      if (shown) table = createCardTable(world, { pickCard: chooseCard, pickPile: () => { if (!drawButton.disabled) move({ kind: 'draw' }); } });
      if (view) drawTable(false);
    } catch {
      // Without 3D the cards and buttons below still play the whole game.
      tableBox.classList.add('has-no-world');
    } finally {
      tableIsLoading = false;
    }
  }

  // --- Playing ---

  function chooseColorFor(card) {
    wildCard = card;
    colorChoice.hidden = !card;
    if (card) colorChoice.querySelector('button').focus({ preventScroll: true });
  }

  function chooseCard(card) {
    if (!isMyTurn()) return;
    if (!playableCards(view).includes(card)) {
      playSound('try');
      say(t('That card does not fit. Match the color, the number or the sign.'));
    } else if (isWild(card)) chooseColorFor(card);
    else move({ kind: 'play', card });
  }

  function move(details) {
    chooseColorFor(null);
    if (online()) {
      colorClashRoom.move(details);
      return;
    }
    makeLocalMove(view.seat, details);
  }

  function makeLocalMove(seat, { kind, card, color }) {
    const done = kind === 'play' ? game.play(seat, card, color) : game[kind](seat);
    if (!done) return;
    if (playMode === 'local' && game.turn !== view.seat && game.winner === null) handIsHidden = true;
    view = game.view(playMode === 'local' ? game.turn : 0);
    show(true);
    planComputerMove();
  }

  function showNextHand() {
    handIsHidden = false;
    show();
    handBox.querySelector('button')?.focus({ preventScroll: true });
  }

  function planComputerMove() {
    clearTimeout(timer);
    if (!shown || playMode !== 'solo' || !game || game.winner !== null || game.turn === 0) return;
    const forgetting = view.hand.length === 1 && !view.saidLastCard[0];
    timer = setTimeout(() => {
      const seat = game.turn;
      if (game.handOf(seat).length === 2) game.sayLastCard(seat);
      makeLocalMove(seat, computerMove(game.view(seat)));
    }, forgetting ? LAST_CARD_WAIT_MS : COMPUTER_WAIT_MS);
  }

  function start() {
    clearTimeout(timer);
    wildCard = null;
    const local = playMode === 'local';
    names = local ? [t('Player 1'), t('Player 2')]
      : [t('You'), ...Array.from({ length: COMPUTER_PLAYERS }, (_, index) => t('Computer {number}', { number: index + 1 }))];
    game = createColorClash(newSeed(), names.length, { forgiving: local });
    handIsHidden = local;
    view = game.view(0);
    show();
  }

  // --- Online match ---

  function waitForAwayPlayer() {
    clearTimeout(awayTimer);
    awayButton.hidden = true;
    if (!online() || !colorClashRoom.host || colorClashRoom.phase !== 'playing' || isMyTurn()) return;
    awayTimer = setTimeout(() => { awayButton.hidden = false; }, AWAY_MS);
  }

  function showOnline() {
    const words = showOnlinePanel(colorClashRoom);
    if (colorClashRoom.view) return;
    // Before the first match there is nothing on the table yet.
    view = null;
    for (const part of [...playParts, colorChoice]) part.hidden = true;
    if (words) announce(words);
  }

  function showOnlineView(isNews) {
    ({ view, names } = colorClashRoom);
    for (const part of playParts) part.hidden = false;
    show(isNews);
    if (view.seat < 0 && view.winner === null) say(t('A match is running. You can play in the next one.'));
  }

  colorClashRoom.watch((what) => {
    // A match can start while another game is on screen. Then the player is out.
    if (!shown || !online()) {
      if (what === 'view') colorClashRoom.giveUp();
      return;
    }
    if (what === 'started') matchJustStarted = true;
    if (what === 'view') showOnlineView(true);
    if (what === 'view' && matchJustStarted) {
      matchJustStarted = false;
      tableBox.scrollIntoView({ block: 'center', behavior: motionIsReduced() ? 'auto' : 'smooth' });
    }
    showOnline();
    if (what === 'host-left') {
      show();
      showCover(t('Match over'));
      say(t('The host left, so the match is over.'));
    }
  });

  return {
    modes: {
      solo: 'Play against the computer',
      local: 'Two players on this device',
      online: 'Play online with friends',
    },
    mode: () => playMode,
    instructions: () => (playMode === 'local'
      ? 'Match the color, the number or the sign of the top card. The first player with no cards wins.'
      : 'Match the color, the number or the sign of the top card. The first player with no cards wins. Press “Last card!” when you have one card left, or you take 2 more.'),
    changed(value) {
      if (online()) colorClashRoom.giveUp();
      clearTimeout(timer);
      playMode = value;
      game = view = wildCard = null;
      handIsHidden = false;
      this.render();
    },
    reset: start,
    render() {
      shown = true;
      configureActions({ canShare: false, canRestart: !online() });
      void openTable();
      if (online()) {
        if (colorClashRoom.view) showOnlineView(false);
        showOnline();
        return;
      }
      hideOnlinePanel();
      for (const part of playParts) part.hidden = false;
      if (game) {
        show();
        planComputerMove();
      } else start();
    },
    /* Runs when the person opens another game. The 3D table closes, and a game against the computer waits. */
    leave() {
      if (online()) colorClashRoom.giveUp();
      shown = false;
      clearTimeout(timer);
      clearTimeout(awayTimer);
      hideOnlinePanel();
      table?.destroy();
      table = null;
    },
  };
}
