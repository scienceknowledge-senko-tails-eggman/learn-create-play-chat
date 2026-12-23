/*
 * Tests — Block Battle
 * What it does: Checks the Block Battle rules, and plays online matches between pretend friends.
 * Branch: pillar/play (merges to main)
 * Connects to: ../pillars/play/games/block-battle-rules.js, ../pillars/play/block-battle-room.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { COLUMNS, SENT_ROW_COLOR, createBlockBattle, pieceSquares } from '../pillars/play/games/block-battle-rules.js';
import { createBlockBattleRoom } from '../pillars/play/block-battle-room.js';

const SEED = '0123456789ab';
const filled = (picture) => [...picture].filter((square) => square !== '0').length;
const bottomRow = (picture) => picture.slice(-COLUMNS);

test('everyone with the same seed gets the same pieces, and all seven come before any repeats', () => {
  const pieces = (seed) => {
    const game = createBlockBattle(seed);
    const colors = [];
    for (let i = 0; i < 7; i += 1) {
      colors.push([...game.picture()].find((square) => square !== '0') || game.coming()[0]);
      game.keep();
      game.drop();
    }
    return colors;
  };
  assert.deepEqual(pieces(SEED), pieces(SEED));
  const game = createBlockBattle(SEED);
  const seen = new Set();
  for (let i = 0; i < 6; i += 1) {
    seen.add(game.coming()[0]);
    game.drop();
  }
  assert.equal(seen.size, 6);
});

test('four turns bring every piece back to the start', () => {
  for (const kind of 'IOTSZJL') {
    const sorted = (squares) => squares.map(String).sort();
    assert.deepEqual(sorted(pieceSquares(kind, 4)), sorted(pieceSquares(kind)));
  }
});

test('pieces stay inside the walls, fall by themselves, and land', () => {
  const game = createBlockBattle(SEED);
  while (game.move(-1));
  assert.equal(game.move(-1), false);
  assert.ok(game.landingSquares().some((index) => index % COLUMNS === 0));
  game.advance(25_000);
  assert.ok(filled(bottomRow(game.picture())) > 0);
  assert.equal(game.over, false);
});

test('a piece can be kept once until the next piece comes', () => {
  const game = createBlockBattle(SEED);
  assert.equal(game.keep(), true);
  assert.equal(game.keep(), false);
  game.drop();
  assert.equal(game.keep(), true);
});

test('stacking to the top ends the game once, and nothing moves after that', () => {
  const game = createBlockBattle(SEED);
  for (let i = 0; i < 30; i += 1) game.drop();
  assert.equal(game.over, true);
  assert.equal(game.takeEvents().filter((event) => event.kind === 'over').length, 1);
  const before = game.picture();
  game.drop();
  game.advance(5000);
  assert.equal(game.move(1), false);
  assert.equal(game.picture(), before);
});

/* A simple player: tries every place and takes the lowest one with the fewest holes. */
function playWell(game) {
  let best = null;
  for (let turns = 0; turns < 4; turns += 1) {
    if (turns) game.turn();
    while (game.move(-1));
    do {
      const landing = game.landingSquares();
      const picture = [...game.picture()];
      let holes = 0;
      for (const index of landing) {
        for (let below = index + COLUMNS; below < 200 && !landing.includes(below) && picture[below] === '0'; below += COLUMNS) holes += 1;
      }
      const height = landing.reduce((total, index) => total + 20 - Math.floor(index / COLUMNS), 0);
      const cost = holes * 20 + height;
      if (!best || cost < best.cost) best = { cost, turns, left: Math.min(...landing.map((index) => index % COLUMNS)) };
    } while (game.move(1));
  }
  for (let i = 0; i <= best.turns; i += 1) game.turn();
  while (game.move(-1));
  while (Math.min(...game.landingSquares().map((index) => index % COLUMNS)) < best.left && game.move(1));
  game.drop();
}

test('full rows clear, score points, and clearing several together sends rows', () => {
  const game = createBlockBattle(SEED);
  for (let i = 0; i < 120 && !game.over; i += 1) playWell(game);
  const events = game.takeEvents();
  const cleared = events.filter((event) => event.kind === 'cleared');
  assert.ok(game.rows >= 10, `cleared ${game.rows} rows`);
  assert.equal(cleared.reduce((total, event) => total + event.rows.length, 0), game.rows);
  assert.ok(game.level > 1);
  const expected = cleared.reduce((total, event) => total + [0, 0, 1, 2, 4][event.rows.length], 0);
  assert.equal(events.filter((event) => event.kind === 'send').reduce((total, event) => total + event.rows, 0), expected);
});

test('rows from a rival arrive under the pieces when the next piece lands', () => {
  const game = createBlockBattle(SEED);
  game.receiveRows(2);
  assert.equal(game.waitingRows(), 2);
  assert.equal(filled(bottomRow(game.picture())), 0);
  game.drop();
  assert.equal(game.waitingRows(), 0);
  const row = [...bottomRow(game.picture())];
  assert.equal(row.filter((square) => square === String(SENT_ROW_COLOR)).length, COLUMNS - 1);
});

test('the slow mode never speeds up, and a race always does', () => {
  const levelAfterTwoMinutes = (pace) => {
    const game = createBlockBattle(SEED, pace);
    for (let i = 0; i < 4; i += 1) game.advance(30_000);
    return game.level;
  };
  assert.equal(levelAfterTwoMinutes('calm'), 1);
  assert.ok(levelAfterTwoMinutes('race') > 1);
});

/* Joins pretend friends in one room. Packets arrive straight away, and the first friend is the host. */
function pretendRoom(...names) {
  const everyone = names.map((name, index) => ({ id: name.toLowerCase(), name, host: index === 0 }));
  const rooms = new Map();
  const seen = new Map(everyone.map(({ id }) => [id, []]));
  for (const { id, host } of everyone) {
    const room = createBlockBattleRoom();
    rooms.set(id, room);
    room.watch((what, details) => seen.get(id).push([what, details]));
    room.connect({ host, me: id, send(packet, reliable, to) {
      for (const [otherId, other] of rooms) {
        if (otherId !== id && (!to || to === otherId)) other.receive(structuredClone(packet), { id, host });
      }
    } });
  }
  const meet = (people) => { for (const { id } of people) rooms.get(id).peopleChanged(people); };
  meet(everyone);
  return { rooms, seen, everyone, leave(id) { rooms.delete(id); meet(everyone.filter((person) => person.id !== id && rooms.has(person.id))); } };
}

test('friends play the same match and everyone hears who won', () => {
  const { rooms, seen } = pretendRoom('Ana', 'Ben', 'Cyrus');
  const [ana, ben, cyrus] = rooms.values();
  assert.equal(ben.start(), false);
  assert.equal(ana.start(), true);
  assert.equal(ben.match, ana.match);
  assert.ok(cyrus.isPlaying());

  ben.report('1'.repeat(200), 40);
  assert.equal(ana.boards.get('ben').picture, '1'.repeat(200));
  assert.equal(cyrus.boards.get('ben').score, 40);

  ana.sendRows(2, 1);
  assert.deepEqual(seen.get('cyrus').at(-1), ['rows', 2]);
  assert.ok(!seen.get('ben').some(([what]) => what === 'rows'));

  ben.giveUp();
  assert.equal(ana.phase, 'playing');
  ana.giveUp();
  for (const room of rooms.values()) assert.deepEqual([room.phase, room.winner], ['finished', 'cyrus']);
  assert.equal(ana.start(), true);
  assert.ok(ben.isPlaying());
});

test('leaving counts as being out, and a match ends when the host leaves', () => {
  const first = pretendRoom('Ana', 'Ben');
  first.rooms.get('ana').start();
  first.leave('ben');
  assert.equal(first.rooms.get('ana').winner, 'ana');

  const second = pretendRoom('Ana', 'Ben', 'Cyrus');
  second.rooms.get('ana').start();
  second.leave('ana');
  assert.deepEqual([second.rooms.get('ben').phase, second.rooms.get('ben').winner], ['finished', null]);
});

test('guests cannot start or end a match, and broken packets change nothing', () => {
  const { rooms } = pretendRoom('Ana', 'Ben', 'Cyrus');
  const [ana, ben] = rooms.values();
  const cyrusGuest = { id: 'cyrus', host: false };
  ben.receive({ kind: 'block-battle-start', match: SEED, players: ['ben', 'cyrus'] }, cyrusGuest);
  assert.equal(ben.phase, 'waiting');
  ana.start();
  const { match } = ana;
  ben.receive({ kind: 'block-battle-end', match, winner: 'cyrus' }, cyrusGuest);
  ben.receive({ kind: 'block-battle-board', match, picture: '<b>', score: 1 }, cyrusGuest);
  ben.receive({ kind: 'block-battle-rows', match, rows: -5 }, cyrusGuest);
  ben.receive({ kind: 'block-battle-out', match }, { id: 'stranger', host: false });
  assert.equal(ben.phase, 'playing');
  assert.equal(ben.alive.size, 3);
  assert.equal(ben.boards.get('cyrus').picture, '0'.repeat(200));
});

test('someone who joins during a match watches and plays the next one', () => {
  const { rooms } = pretendRoom('Ana', 'Ben');
  const ana = rooms.get('ana');
  ana.start();
  const late = createBlockBattleRoom();
  late.connect({ host: false, me: 'dee', send() {} });
  late.peopleChanged([...ana.people, { id: 'dee', name: 'Dee', host: false }]);
  late.receive({ kind: 'block-battle-start', match: ana.match, players: ana.players }, { id: 'ana', host: true });
  assert.equal(late.phase, 'playing');
  assert.equal(late.isPlaying(), false);
});

test('opening a room waits until the room script is ready', () => {
  const room = createBlockBattleRoom();
  let opened = 0;
  room.open();
  room.ready({ open: () => { opened += 1; } });
  assert.equal(opened, 1);
  assert.equal(room.phase, 'opening');
  room.open();
  assert.equal(opened, 1);
  room.failed('No connection');
  assert.deepEqual([room.phase, room.problem], ['closed', 'No connection']);
});

test('Block Battle is in the Play menu, and the old Games tile that repeated Chess is gone', async () => {
  const builder = await readFile('tools/build_hosted_assets.py', 'utf8');
  const playGroup = builder.match(/\("play", "Play", \(([^)]*)\)/)[1];
  assert.match(playGroup, /"games\.html#block-battle"/);
  assert.doesNotMatch(playGroup, /"games\.html"/);
});
