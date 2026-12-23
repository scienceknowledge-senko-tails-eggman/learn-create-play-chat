/*
 * Play Pillar — Block Battle
 * What it does: Runs Block Battle for one player, two players on one device, or up to eight friends online.
 * Branch: pillar/play (merges to main)
 * Connects to: ../games.js, ./block-battle-rules.js, ./block-battle-board.js, ../block-battle-room.js
 */
import { t } from '../i18n.js';
import { motionIsReduced } from '../motion.js';
import { playSound } from '../game-sounds.js';
import { blockBattleRoom } from '../block-battle-room.js';
import { createPlayerArea, createRivalArea, makeElement } from './block-battle-board.js';
import { newSeed } from './puzzles.js';
import { createBlockBattle } from './block-battle-rules.js';

const COUNTDOWN_STEPS = 3;
const COUNTDOWN_STEP_MS = 700;
const FLASH_MS = 160;
// Holding left or right moves once, waits, and then keeps moving.
const REPEAT_WAIT_MS = 170;
const REPEAT_EVERY_MS = 45;
const REPORT_EVERY_MS = 120;
// Browsers stop drawing hidden tabs, so an online match uses a slow timer there.
const HIDDEN_TICK_MS = 500;
const LONGEST_STEP_MS = 1500;

const ARROW_KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down', ArrowUp: 'turn' };
const LETTER_KEYS = { KeyA: 'left', KeyD: 'right', KeyS: 'down', KeyW: 'turn' };
const ONE_PLAYER_KEYS = [{ ...ARROW_KEYS, ...LETTER_KEYS, KeyX: 'turn', KeyZ: 'turnBack', Space: 'drop', KeyC: 'keep' }];
const TWO_PLAYER_KEYS = [
  { ...LETTER_KEYS, Space: 'drop', KeyE: 'keep' },
  { ...ARROW_KEYS, Enter: 'drop', Slash: 'keep' },
];
const PACE = { solo: 'normal', calm: 'calm', local: 'race', online: 'race' };

/* announce shows words in the status line, and configureActions shows the right buttons above the board. */
export function blockBattleController({ stage, announce, configureActions }) {
  const seatsBox = stage.querySelector('#block-battle-seats');
  const rivalsBox = stage.querySelector('#block-battle-rivals');
  const onlineBox = stage.querySelector('#block-battle-online');
  const roomButton = stage.querySelector('#block-battle-open-room');
  const inviteButton = stage.querySelector('#block-battle-copy-invite');
  const startButton = stage.querySelector('#block-battle-start-match');
  const pauseButton = stage.querySelector('#block-battle-pause');
  const peopleLine = stage.querySelector('#block-battle-people');
  const invited = new URL(location.href).searchParams.has('together');

  let playMode = invited ? 'online' : 'solo';
  let shown = false;
  // ready, counting, playing, paused or over
  let phase = 'ready';
  let seats = [];
  let rivals = new Map();
  let countdownEnds = 0;
  let lastTick = 0;
  let lastReport = 0;
  let lastPicture = '';
  let rowsSentCount = 0;
  let frame = 0;
  let hiddenTimer = 0;

  const isRunning = () => phase === 'counting' || phase === 'playing';
  const online = () => playMode === 'online';

  // --- Players on this device ---

  function createSeat(name, keys, seed) {
    const seat = { name, keys, held: new Map(), game: createBlockBattle(seed, PACE[playMode]), flash: [], flashEnds: 0 };
    seat.area = createPlayerArea({ name, press: (action) => press(seat, action), release: (action) => release(seat, action) });
    return seat;
  }

  function setSeats(seed) {
    const names = playMode === 'local' ? [t('Player 1'), t('Player 2')] : [t('You')];
    const keys = playMode === 'local' ? TWO_PLAYER_KEYS : ONE_PLAYER_KEYS;
    seats = names.map((name, index) => createSeat(name, keys[index], seed));
    seatsBox.replaceChildren(...seats.map((seat) => seat.area.root));
    stage.dataset.players = seats.length;
    for (const seat of seats) seat.area.draw(seat.game);
  }

  function act(seat, action) {
    const { game } = seat;
    if (phase !== 'playing' || game.over) return;
    if (action === 'left') game.move(-1);
    else if (action === 'right') game.move(1);
    else if (action === 'turn') game.turn(1);
    else if (action === 'turnBack') game.turn(-1);
    else if (action === 'drop') game.drop();
    else if (action === 'keep') game.keep();
  }

  function press(seat, action) {
    if (seat.held.has(action)) return;
    seat.held.set(action, performance.now() + REPEAT_WAIT_MS);
    if (action === 'down') seat.game.setFastFall(true);
    act(seat, action);
  }

  function release(seat, action) {
    seat.held.delete(action);
    if (action === 'down') seat.game.setFastFall(false);
  }

  function releaseAll() {
    for (const seat of seats) for (const action of [...seat.held.keys()]) release(seat, action);
  }

  function repeatHeldMoves(seat, now) {
    for (const action of ['left', 'right']) {
      while (seat.held.has(action) && now >= seat.held.get(action)) {
        act(seat, action);
        seat.held.set(action, seat.held.get(action) + REPEAT_EVERY_MS);
      }
    }
  }

  // --- One moment of the game ---

  function handleEvents(seat, now) {
    for (const event of seat.game.takeEvents()) {
      if (event.kind === 'landed') playSound('step');
      if (event.kind === 'cleared') {
        playSound(event.rows.length === 4 ? 'win' : 'good');
        if (!motionIsReduced()) Object.assign(seat, { flash: event.rows, flashEnds: now + FLASH_MS });
      }
      if (event.kind === 'send') sendRows(seat, event.rows);
      if (event.kind === 'over') seatIsOut(seat);
    }
  }

  function sendRows(seat, rows) {
    if (online()) blockBattleRoom.sendRows(rows, rowsSentCount++);
    else for (const other of seats) if (other !== seat) other.game.receiveRows(rows);
  }

  function seatIsOut(seat) {
    if (online()) {
      seat.area.showCover(t('You are out'));
      announce('You are out. Watch the others finish.');
      blockBattleRoom.giveUp();
      return;
    }
    // Two boards can fill up in the same moment, so only the first one decides.
    if (phase === 'over') return;
    setPhase('over');
    const winner = seats.find((other) => other !== seat);
    playSound(winner ? 'win' : 'try');
    if (!winner) {
      seat.area.showCover(t('Game over'), bigButton('Play again', start));
      announce('Game over. {rows} rows, {score} points.', { rows: seat.game.rows, score: seat.game.score });
      return;
    }
    seat.area.showCover(t('Out'));
    winner.area.showCover(t('You won!'), bigButton('Play again', start));
    announce('{name} wins!', { name: winner.name });
  }

  function report(now) {
    if (!online() || now - lastReport < REPORT_EVERY_MS) return;
    const picture = seats[0].game.picture();
    if (picture === lastPicture) return;
    lastReport = now;
    lastPicture = picture;
    blockBattleRoom.report(picture, seats[0].game.score);
  }

  function step(now) {
    const elapsed = Math.min(LONGEST_STEP_MS, now - lastTick);
    lastTick = now;
    if (phase === 'counting') {
      const left = Math.ceil((countdownEnds - now) / COUNTDOWN_STEP_MS);
      if (left > 0) {
        for (const seat of seats) seat.area.showCover(String(left));
        return;
      }
      setPhase('playing');
      for (const seat of seats) seat.area.showCover('');
      announce(seats.length > 1 || online() ? 'Go! The last player left wins.' : 'Playing. Fill whole rows to clear them.');
    }
    for (const seat of seats) {
      if (phase !== 'playing') break;
      if (!seat.game.over) {
        repeatHeldMoves(seat, now);
        seat.game.advance(elapsed);
      }
      // A key press can end the game between two moments, so events are read even after it is over.
      handleEvents(seat, now);
    }
    report(now);
  }

  function draw(now) {
    for (const seat of seats) seat.area.draw(seat.game, now < seat.flashEnds ? seat.flash : []);
  }

  function tick(now) {
    frame = 0;
    step(now);
    draw(now);
    if (isRunning()) frame = requestAnimationFrame(tick);
  }

  // --- Starting, pausing and stopping ---

  function bigButton(label, action) {
    const button = makeElement('button', 'game-button', t(label));
    button.type = 'button';
    button.addEventListener('click', action);
    return button;
  }

  function setPhase(next) {
    phase = next;
    pauseButton.hidden = online() || !(isRunning() || phase === 'paused');
    pauseButton.textContent = t(phase === 'paused' ? 'Keep playing' : 'Pause');
    pauseButton.setAttribute('aria-pressed', String(phase === 'paused'));
    clearInterval(hiddenTimer);
    if (!isRunning()) return;
    if (online()) hiddenTimer = setInterval(() => { if (document.hidden) step(performance.now()); }, HIDDEN_TICK_MS);
    if (!frame) {
      lastTick = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  function begin(seed) {
    lastPicture = '';
    setSeats(seed);
    countdownEnds = performance.now() + COUNTDOWN_STEPS * COUNTDOWN_STEP_MS;
    setPhase('counting');
    announce('Get ready!');
    stage.focus({ preventScroll: true });
    seatsBox.scrollIntoView({ block: 'nearest', behavior: motionIsReduced() ? 'auto' : 'smooth' });
  }

  function start() {
    if (online()) blockBattleRoom.start();
    else begin(newSeed());
  }

  function togglePause() {
    if (online() || !(phase === 'playing' || phase === 'paused')) return;
    const pausing = phase === 'playing';
    releaseAll();
    setPhase(pausing ? 'paused' : 'playing');
    for (const seat of seats) seat.area.showCover(pausing ? t('Paused') : '');
    announce(pausing ? 'Paused.' : 'Playing.');
    if (!pausing) stage.focus({ preventScroll: true });
  }

  function showReady() {
    setPhase('ready');
    setSeats(newSeed());
    const [first, ...others] = seats;
    for (const seat of others) seat.area.showCover(t('Ready'));
    if (online()) first.area.showCover(t('Waiting to start'));
    else first.area.showCover('', bigButton('Start game', start));
  }

  // --- Online match ---

  function showRivals() {
    rivals = new Map();
    for (const [id, board] of blockBattleRoom.boards) {
      if (id === blockBattleRoom.me) continue;
      const rival = createRivalArea(board.name || t('Guest'));
      rivals.set(id, rival);
    }
    rivalsBox.replaceChildren(...[...rivals.values()].map((rival) => rival.root));
    for (const [id, rival] of rivals) rival.draw(blockBattleRoom.boards.get(id));
  }

  function showOnline() {
    onlineBox.hidden = rivalsBox.hidden = !online();
    if (!online()) return;
    const { phase: roomPhase, host, people, problem } = blockBattleRoom;
    const connected = !['closed', 'opening'].includes(roomPhase);
    roomButton.hidden = connected;
    roomButton.disabled = roomPhase === 'opening';
    roomButton.textContent = t(invited ? 'Join the match' : 'Open a room');
    inviteButton.hidden = !connected;
    startButton.hidden = !connected || !host || roomPhase === 'playing';
    startButton.disabled = people.length < 2;
    startButton.textContent = t(roomPhase === 'finished' ? 'Play again' : 'Start match');
    peopleLine.textContent = connected ? t('In the room: {names}', { names: people.map((person) => person.name).join(', ') }) : '';
    if (isRunning() || roomPhase === 'playing' || roomPhase === 'finished') return;
    if (problem) announce(problem);
    else if (roomPhase === 'opening') announce('Opening the room…');
    else if (!connected) announce(invited ? 'A friend invited you. Join the match to play.' : 'Open a room, then send the invite link to your friends. Up to 8 people can play.');
    else if (people.length < 2) announce('Send the invite link to a friend. You can start when they are here.');
    else announce(host ? 'Everyone here? Start the match.' : 'The host starts the match.');
  }

  function matchStarted() {
    showRivals();
    if (blockBattleRoom.isPlaying()) begin(blockBattleRoom.match);
    else {
      showReady();
      seats[0].area.showCover(t('Next match'));
      announce('A match is running. You can play in the next one.');
    }
  }

  function matchFinished() {
    const { winner, me } = blockBattleRoom;
    releaseAll();
    setPhase('over');
    const words = !winner ? t('Match over') : winner === me ? t('You won!') : t('{name} wins!', { name: blockBattleRoom.nameOf(winner) || blockBattleRoom.boards.get(winner)?.name || t('Guest') });
    for (const seat of seats) seat.area.showCover(words);
    if (winner) announce(words);
    else announce('The host left, so the match is over.');
    playSound(winner === me ? 'win' : 'info');
  }

  blockBattleRoom.watch((what, details) => {
    // A match can start or end while another game is on screen. Then the player is out.
    if (!shown || !online()) {
      if (what === 'started') blockBattleRoom.giveUp();
      return;
    }
    if (what === 'started') matchStarted();
    else if (what === 'finished') matchFinished();
    else if (what === 'rows') seats[0].game.receiveRows(details);
    else if (what === 'board') rivals.get(details)?.draw(blockBattleRoom.boards.get(details));
    else if (what === 'closed') {
      rivalsBox.replaceChildren();
      showReady();
    }
    if (what !== 'board' && what !== 'rows') showOnline();
  });

  roomButton.addEventListener('click', () => blockBattleRoom.open());
  inviteButton.addEventListener('click', () => blockBattleRoom.copyInvite());
  startButton.addEventListener('click', start);
  pauseButton.addEventListener('click', togglePause);

  // --- Keyboard ---

  function seatFor(code) {
    return seats.find((seat) => Object.hasOwn(seat.keys, code));
  }

  document.addEventListener('keydown', (event) => {
    // Keys play the game only when no button, field or link is in use.
    const free = event.target === document.body || event.target === stage;
    if (!shown || !free || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'KeyP') {
      togglePause();
      return;
    }
    const seat = isRunning() && seatFor(event.code);
    if (!seat) return;
    event.preventDefault();
    press(seat, seat.keys[event.code]);
  });
  document.addEventListener('keyup', (event) => {
    const seat = seatFor(event.code);
    if (seat) release(seat, seat.keys[event.code]);
  });
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && phase === 'playing') togglePause();
  });
  window.addEventListener('resize', () => { if (shown) draw(performance.now()); });

  return {
    modes: {
      solo: 'Play on your own',
      calm: 'Play on your own, always slow',
      local: 'Two players on this device',
      online: 'Play online with friends',
    },
    mode: () => playMode,
    instructions: () => playMode === 'local'
      ? 'Player 1: A and D move, W turns, S goes down, Space drops, E keeps. Player 2: arrow keys, Enter drops, / keeps. Clear 2 or more rows together to send rows to your friend.'
      : online()
        ? 'Arrow keys move and turn. Space drops the piece. C keeps it for later. Or use the buttons under the board. Clear 2 or more rows together to send rows to a rival.'
        : 'Arrow keys move and turn. Space drops the piece. C keeps it for later. Or use the buttons under the board. P pauses.',
    changed(value) {
      if (online()) blockBattleRoom.giveUp();
      playMode = value;
      this.render();
    },
    reset: start,
    render() {
      shown = true;
      rivalsBox.replaceChildren();
      showReady();
      showOnline();
      configureActions({ canShare: false, canRestart: !online() });
      if (!online()) announce('Press Start game when you are ready.');
    },
    /* Runs when the person opens another game. */
    leave() {
      if (online()) blockBattleRoom.giveUp();
      shown = false;
      releaseAll();
      setPhase('ready');
    },
  };
}
