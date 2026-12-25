/*
 * Tests — Color Clash
 * What it does: Checks the Color Clash rules, and plays online matches between pretend friends.
 * Branch: pillar/play (merges to main)
 * Connects to: ../pillars/play/games/color-clash-rules.js, ../pillars/play/color-clash-room.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { cardFits, computerMove, createColorClash, fullDeck, playableCards } from '../pillars/play/games/color-clash-rules.js';
import { createColorClashRoom, validView } from '../pillars/play/color-clash-room.js';

const seedFor = (number) => number.toString(16).padStart(12, '0');
const makeMove = (game, seat, { kind, card, color }) => (kind === 'play' ? game.play(seat, card, color) : game[kind](seat));

/* Plays until someone wins, and calls check after every move. */
function playToTheEnd(game, check = () => {}) {
  for (let count = 0; count < 3000 && game.winner === null; count += 1) {
    const seat = game.turn;
    if (game.handOf(seat).length === 2) game.sayLastCard(seat);
    assert.ok(makeMove(game, seat, computerMove(game.view(seat))));
    check(game);
  }
}

/* Finds a game where the first player holds a card like this and may play it. */
function gameWith(value, playerCount) {
  for (let number = 1; number < 5000; number += 1) {
    const game = createColorClash(seedFor(number * 7919), playerCount);
    const card = playableCards(game.view(0)).find((name) => name.endsWith(`-${value}`));
    if (card) return { game, card };
  }
  throw new Error(`No game found for ${value}`);
}

test('the deck has 108 cards, everyone starts with seven, and the first card is a number', () => {
  assert.equal(fullDeck().length, 108);
  for (let number = 1; number < 60; number += 1) {
    const { counts, top, color } = createColorClash(seedFor(number * 104729), 4).view(0);
    assert.deepEqual(counts, [7, 7, 7, 7]);
    assert.match(top, /^(red|yellow|green|blue)-\d$/);
    assert.ok(top.startsWith(color));
  }
});

test('a card fits by color, by number or sign, or when it is wild', () => {
  assert.ok(cardFits('red-3', 'red-9', 'red'));
  assert.ok(cardFits('blue-9', 'red-9', 'red'));
  assert.ok(cardFits('wild-draw4', 'red-9', 'red'));
  assert.ok(!cardFits('blue-3', 'red-9', 'red'));
  // After a wild card, only the picked color counts.
  assert.ok(cardFits('green-1', 'wild-color', 'green'));
  assert.ok(!cardFits('red-1', 'wild-color', 'green'));
});

test('skip, reverse and +2 change who plays next', () => {
  const afterPlaying = (value, players) => {
    const { game, card } = gameWith(value, players);
    assert.ok(game.play(0, card));
    return game;
  };
  assert.equal(afterPlaying('skip', 4).turn, 2);
  assert.equal(afterPlaying('reverse', 4).turn, 3);
  assert.equal(afterPlaying('reverse', 2).turn, 0);
  const game = afterPlaying('draw2', 4);
  assert.equal(game.turn, 2);
  assert.equal(game.handOf(1).length, 9);
});

test('a wild card needs a color, and +4 gives the next player four cards', () => {
  const { game, card } = gameWith('draw4', 3);
  assert.equal(game.play(0, card), false);
  assert.equal(game.play(0, card, 'purple'), false);
  assert.ok(game.play(0, card, 'blue'));
  assert.equal(game.view(0).color, 'blue');
  assert.equal(game.handOf(1).length, 11);
  assert.equal(game.turn, 2);
});

test('nobody can play out of turn, play a card they do not have, or take two cards', () => {
  const game = createColorClash(seedFor(99), 3);
  assert.equal(game.draw(1), false);
  assert.equal(game.keep(0), false);
  const missing = fullDeck().find((card) => !game.handOf(0).includes(card));
  assert.equal(game.play(0, missing, 'red'), false);
  assert.ok(game.draw(0));
  assert.equal(game.draw(0), false);
});

test('full games always end, and no card is lost or copied', () => {
  for (const players of [2, 3, 5, 8]) {
    for (let number = 1; number < 25; number += 1) {
      const game = createColorClash(seedFor(number * 15485863), players);
      playToTheEnd(game, () => {
        const view = game.view(0);
        assert.ok(validView(view, players));
        assert.ok(view.counts.reduce((total, count) => total + count, 0) < 108);
      });
      assert.notEqual(game.winner, null);
      assert.equal(game.handOf(game.winner).length, 0);
    }
  }
});

test('forgetting to say "Last card!" costs two cards, but not in a forgiving game', () => {
  const playSilently = (forgiving) => {
    let forgot = 0;
    for (let number = 1; number < 40; number += 1) {
      const game = createColorClash(seedFor(number * 32452843), 3, { forgiving });
      for (let count = 0; count < 200 && game.winner === null; count += 1) {
        makeMove(game, game.turn, computerMove(game.view(game.turn)));
        forgot += game.view(0).events.filter((event) => event.kind === 'forgot').length;
      }
    }
    return forgot;
  };
  assert.ok(playSilently(false) > 0);
  assert.equal(playSilently(true), 0);
});

test('a player who leaves is passed over, and the last one left wins', () => {
  const game = createColorClash(seedFor(5), 3);
  assert.ok(game.leave(0));
  assert.equal(game.turn, 1);
  assert.ok(game.leave(2));
  assert.equal(game.winner, 1);
  assert.equal(game.leave(1), false);
});

test('a view shows only your own cards', () => {
  const game = createColorClash(seedFor(12), 3);
  const view = game.view(1);
  assert.deepEqual(view.hand, game.handOf(1));
  assert.deepEqual(game.view(-1).hand, []);
  assert.deepEqual(Object.keys(view).sort((first, second) => first.localeCompare(second)),
    ['color', 'counts', 'direction', 'events', 'hand', 'left', 'saidLastCard', 'seat', 'taken', 'top', 'turn', 'winner']);
});

/* Joins pretend friends in one room. Packets arrive straight away, and the first friend is the host. */
function pretendRoom(...names) {
  const everyone = names.map((name, index) => ({ id: name.toLowerCase(), name, host: index === 0 }));
  const rooms = new Map();
  const packets = [];
  for (const { id, host } of everyone) {
    const room = createColorClashRoom();
    rooms.set(id, room);
    room.connect({ host, me: id, send(packet, reliable, to) {
      packets.push({ packet, from: id, to });
      for (const [otherId, other] of rooms) {
        if (otherId !== id && (!to || to === otherId)) other.receive(structuredClone(packet), { id, host });
      }
    } });
  }
  const meet = (people) => { for (const { id } of people) rooms.get(id).peopleChanged(people); };
  meet(everyone);
  return { rooms, packets, everyone, leave(id) { rooms.delete(id); meet(everyone.filter((person) => rooms.has(person.id))); } };
}

test('friends play a whole match online, and everyone sees the same table', () => {
  const { rooms } = pretendRoom('Ana', 'Ben', 'Cyrus');
  const [ana, ben, cyrus] = rooms.values();
  assert.equal(ben.start(), false);
  assert.equal(ana.start(), true);
  for (let count = 0; count < 3000 && ana.phase === 'playing'; count += 1) {
    const player = [ana, ben, cyrus][ana.view.turn];
    if (player.view.hand.length === 2) player.move({ kind: 'sayLastCard' });
    player.move(computerMove(player.view));
    assert.deepEqual([ben.view.top, ben.view.turn, ben.view.counts], [ana.view.top, ana.view.turn, ana.view.counts]);
  }
  for (const room of rooms.values()) assert.deepEqual([room.phase, room.view.winner], ['finished', ana.view.winner]);
  assert.equal(ana.start(), true);
  assert.ok(ben.isPlaying());
});

test('cards are private: each view goes to one person, and the match code does not give away the deck', () => {
  const { rooms, packets } = pretendRoom('Ana', 'Ben', 'Cyrus');
  const ana = rooms.get('ana');
  ana.start();
  const views = packets.filter(({ packet }) => packet.kind === 'color-clash-view');
  assert.equal(views.length, 2);
  for (const { packet, to } of views) assert.equal(packet.players[packet.view.seat], to);
  assert.notDeepEqual(createColorClash(ana.match, 3).handOf(0), ana.view.hand);
});

test('guests cannot cheat, and broken packets change nothing', () => {
  const { rooms } = pretendRoom('Ana', 'Ben', 'Cyrus');
  const [ana, ben] = rooms.values();
  ana.start();
  const before = structuredClone(ana.view);
  const { match } = ana;
  const cyrusGuest = { id: 'cyrus', host: false };
  ana.receive({ kind: 'color-clash-move', match }, cyrusGuest);
  for (const kind of ['draw', 'leave', 'constructor', 'skipTurn']) ana.receive({ kind: 'color-clash-move', match, move: { kind } }, cyrusGuest);
  ana.receive({ kind: 'color-clash-out', match }, { id: 'stranger', host: false });
  assert.deepEqual(ana.view, before);

  const benBefore = structuredClone(ben.view);
  const good = { kind: 'color-clash-view', match, players: ana.players, names: ana.names, view: benBefore };
  ben.receive({ ...good, view: { ...benBefore, turn: 1 } }, cyrusGuest);
  for (const broken of [{ top: '<b>' }, { hand: ['red-99'] }, { turn: 7 }, { counts: [1] }, { events: [{ kind: 'play', seat: 0, card: 'x' }] }]) {
    ben.receive({ ...good, view: { ...benBefore, ...broken } }, { id: 'ana', host: true });
  }
  assert.deepEqual(ben.view, benBefore);
});

test('leaving online: the game goes on without a guest, and stops when the host leaves', () => {
  const first = pretendRoom('Ana', 'Ben', 'Cyrus');
  first.rooms.get('ana').start();
  first.rooms.get('ben').giveUp();
  assert.equal(first.rooms.get('cyrus').view.left[1], true);
  first.leave('cyrus');
  assert.deepEqual([first.rooms.get('ana').phase, first.rooms.get('ana').view.winner], ['finished', 0]);

  const second = pretendRoom('Ana', 'Ben', 'Cyrus');
  second.rooms.get('ana').start();
  second.leave('ana');
  assert.equal(second.rooms.get('ben').phase, 'finished');
});

test('the host can play on when someone is away, and a late friend can watch', () => {
  const { rooms } = pretendRoom('Ana', 'Ben');
  const ana = rooms.get('ana');
  ana.start();
  const { turn } = ana.view;
  ana.skipWaitingPlayer();
  assert.notEqual(ana.view.turn, turn);

  const late = createColorClashRoom();
  late.connect({ host: false, me: 'dee', send() {} });
  rooms.set('dee', late);
  ana.synchronize('dee');
  assert.equal(late.view.seat, -1);
  assert.equal(late.isPlaying(), false);
});

test('draw animations accept only amounts the rules can send', () => {
  const view = createColorClash(seedFor(15), 2).view(0);
  for (const amount of [0, 1, 2, 3, 4, 5, 108]) {
    view.events = [{ kind: 'draw', seat: 0, amount }];
    assert.equal(validView(view, 2), [1, 2, 3, 4].includes(amount));
  }
});
