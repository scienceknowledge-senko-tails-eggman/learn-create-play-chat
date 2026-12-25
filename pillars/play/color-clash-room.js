/*
 * Play Pillar — Color Clash match with friends online
 * What it does: Keeps one Color Clash match in step. The host's device deals and checks every move, and each player only gets their own cards.
 * Branch: pillar/play (merges to main)
 * Connects to: ./game-room.js, ./games/color-clash-rules.js, ./games/color-clash.js, deploy/vercel/activity.js
 */
import { createGameRoom } from './game-room.js';
import { COLORS, FEWEST_PLAYERS, KNOWN_CARDS, MOST_PLAYERS, createColorClash, fullDeck } from './games/color-clash-rules.js';
import { newSeed, validSeed } from './games/puzzles.js';

const MOVES = new Set(['play', 'draw', 'keep', 'sayLastCard']);
const EVENT_KINDS = new Set(['play', 'draw', 'keep', 'last', 'forgot', 'left']);
// A draw event represents one card, a missed call, a draw-two or a draw-four.
const MOST_PER_DRAW = 4;
const ALL_CARDS = fullDeck().length;

const isList = (value, length, check) => Array.isArray(value) && value.length === length && value.every((item) => check(item));
const isCount = (value) => Number.isInteger(value) && value >= 0 && value <= ALL_CARDS;
const isTrueOrFalse = (value) => typeof value === 'boolean';

/* Checks a view from the host before the page draws it, because packets come from another person's browser. */
export function validView(view, playerCount) {
  if (!view || typeof view !== 'object') return false;
  const isSeat = (value) => Number.isInteger(value) && value >= 0 && value < playerCount;
  const isCard = (card) => KNOWN_CARDS.has(card);
  return (view.seat === -1 || isSeat(view.seat))
    && isSeat(view.turn) && (view.winner === null || isSeat(view.winner))
    && [1, -1].includes(view.direction) && COLORS.includes(view.color) && isCard(view.top)
    && (view.taken === null || isCard(view.taken))
    && Array.isArray(view.hand) && view.hand.length <= ALL_CARDS && view.hand.every(isCard)
    && isList(view.counts, playerCount, isCount)
    && isList(view.saidLastCard, playerCount, isTrueOrFalse) && isList(view.left, playerCount, isTrueOrFalse)
    && Array.isArray(view.events) && view.events.length <= playerCount * 3
    && view.events.every((event) => event && EVENT_KINDS.has(event.kind) && isSeat(event.seat)
      && (event.kind !== 'play' || isCard(event.card)) && (event.kind !== 'draw' || (isCount(event.amount) && event.amount > 0 && event.amount <= MOST_PER_DRAW)));
}

const noMatch = () => ({ players: [], names: [], view: null });

export function createColorClashRoom() {
  // Only the host has the whole game. Guests have their own view.
  let game = null;
  const room = createGameRoom('color-clash', noMatch);
  const seatOf = (id) => room.players.indexOf(id);

  function showView(view) {
    room.view = view;
    room.phase = view.winner === null ? 'playing' : 'finished';
    room.changed('view');
  }

  function sendView(id) {
    room.send('view', { players: room.players, names: room.names, view: game.view(seatOf(id)) }, { to: id });
  }

  function shareViews() {
    for (const { id } of room.people) if (id !== room.me) sendView(id);
    showView(game.view(seatOf(room.me)));
  }

  function makeMove(id, move) {
    const { kind, card, color } = move || {};
    const seat = seatOf(id);
    if (!game || seat < 0 || !MOVES.has(kind)) return false;
    const done = kind === 'play' ? game.play(seat, card, color) : game[kind](seat);
    if (done) shareViews();
    return done;
  }

  function leaveMatch(id) {
    const seat = seatOf(id);
    if (seat >= 0 && game?.leave(seat)) shareViews();
  }

  return Object.assign(room, {
    isPlaying: () => room.phase === 'playing' && room.view.seat >= 0 && !room.view.left[room.view.seat],

    start() {
      if (!room.isConnected() || !room.host || room.phase === 'playing' || room.people.length < FEWEST_PLAYERS) return false;
      const present = room.people.slice(0, MOST_PLAYERS);
      Object.assign(room, { match: newSeed(), players: present.map((person) => person.id), names: present.map((person) => person.name) });
      // The deck uses its own secret seed. Guests see the match code, so it must not give the cards away.
      game = createColorClash(newSeed(), present.length);
      room.changed('started');
      shareViews();
      return true;
    },

    /* move is { kind, card, color }. The host checks it before anyone sees it. */
    move(move) {
      if (room.host) makeMove(room.me, move);
      else if (room.isPlaying()) room.send('move', { move });
    },

    /* Lets the host move the game on when somebody is away. */
    skipWaitingPlayer() {
      if (room.host && room.phase === 'playing' && game.skipTurn(game.turn)) shareViews();
    },

    giveUp() {
      if (!room.isPlaying()) return;
      if (room.host) leaveMatch(room.me);
      else room.send('out');
    },

    // --- Used by the Work together room (deploy/vercel/activity.js) ---

    peopleChanged(people) {
      if (!room.isConnected()) return;
      room.people = people;
      const present = new Set(people.map((person) => person.id));
      if (room.host && room.phase === 'playing') for (const id of room.players) if (!present.has(id)) leaveMatch(id);
      if (room.phase === 'playing' && !people.some((person) => person.host)) {
        room.phase = 'finished';
        room.changed('host-left');
      }
      room.changed('people');
    },

    /* Shows the table to a person who just joined, or came back. */
    synchronize(to) {
      if (!game || !['playing', 'finished'].includes(room.phase)) return;
      if (to) sendView(to);
      else shareViews();
    },

    receive(packet, sender) {
      if (!room.isConnected()) return;
      if (packet.kind === 'color-clash-view') receiveView(packet, sender);
      else if (!room.host || packet.match !== room.match) return;
      else if (packet.kind === 'color-clash-out') leaveMatch(sender.id);
      // After a refused move, the player gets the true table again.
      else if (packet.kind === 'color-clash-move' && !makeMove(sender.id, packet.move) && game) sendView(sender.id);
    },
  });

  function receiveView({ match, players, names, view }, sender) {
    if (!sender.host || room.host || !validSeed(match) || !Array.isArray(players)) return;
    const isShortText = (value) => typeof value === 'string' && value.length < 80;
    if (players.length < FEWEST_PLAYERS || players.length > MOST_PLAYERS || !players.every(isShortText)) return;
    if (!isList(names, players.length, isShortText) || !validView(view, players.length)) return;
    if (view.seat !== players.indexOf(room.me)) return;
    const isNew = match !== room.match || room.phase === 'waiting';
    Object.assign(room, { match, players, names });
    if (isNew && view.winner === null) room.changed('started');
    showView(view);
  }
}

export const colorClashRoom = createColorClashRoom();
