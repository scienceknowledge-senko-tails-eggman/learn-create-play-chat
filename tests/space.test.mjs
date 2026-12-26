/*
 * Tests — Space rules
 * What it does: Checks opening, waiting, side by side, focus on one thing, closing and links.
 * Branch: main
 * Connects to: ../pillars/shared/space-state.js, ../pillars/things.json
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  changeView, cleanAddress, closeThing, EMPTY_SPACE, fitRoom, goHome, isShown, linkTo, MAX_OPEN,
  openThing, readHash, roomFor, showThing, spaceHash, thingKey,
} from '../pillars/shared/space-state.js';

const catalogue = JSON.parse(readFileSync('pillars/things.json', 'utf8'));
const KEYS = catalogue.things.map(thing => thing.address);
const PAGES = new Set(KEYS.map(address => address.split('#')[0]).concat('books.html'));
const ORIGIN = 'https://example.test';

function open(space, address, options, room = 2) {
  return openThing(space, { address, key: thingKey(address, KEYS) }, room, options).space;
}

test('One thing at a time: the last one waits and nothing closes', () => {
  let space = open(EMPTY_SPACE, 'atlas.html');
  space = open(space, 'community.html');
  assert.deepEqual(space.shown, [2]);
  assert.equal(space.things.length, 2);
  assert.equal(isShown(space, 1), false);
  space = showThing(space, 1, 2);
  assert.deepEqual(space.shown, [1]);
});

test('Side by side keeps the thing you use and lets another one wait', () => {
  let space = open(EMPTY_SPACE, 'atlas.html');
  space = open(space, 'community.html', { beside: true });
  assert.equal(space.view, 'beside');
  assert.deepEqual(space.shown, [1, 2]);
  space = open(space, 'music.html');
  assert.deepEqual(space.shown, [2, 3], 'community was active, so the atlas waits');
  assert.equal(space.things.length, 3);
});

test('Opening the same thing twice goes back to it', () => {
  let space = open(EMPTY_SPACE, 'games.html#chess');
  space = open(space, 'games.html#sudoku');
  space = open(space, 'games.html#chess');
  assert.equal(space.things.length, 2);
  assert.equal(space.active, 1);
});

test('Focus on one thing and back to side by side', () => {
  let space = open(EMPTY_SPACE, 'study.html');
  space = open(space, 'music.html', { beside: true });
  space = changeView(space, 'one', 2);
  assert.deepEqual(space.shown, [2]);
  space = changeView(space, 'beside', 2);
  assert.deepEqual(space.shown, [1, 2]);
  assert.equal(space.active, 2);
});

test('Closing shows a neighbour, and closing the last thing goes home', () => {
  let space = open(open(open(EMPTY_SPACE, 'atlas.html'), 'music.html'), 'study.html');
  space = closeThing(space, 3);
  assert.deepEqual(space.shown, [2]);
  space = closeThing(space, 1);
  assert.deepEqual(space.shown, [2], 'closing a waiting thing changes nothing on screen');
  space = closeThing(space, 2);
  assert.equal(space.home, true);
  assert.equal(space.active, null);
});

test('Going home keeps every thing open', () => {
  const space = goHome(open(EMPTY_SPACE, 'music.html'));
  assert.equal(space.things.length, 1);
  assert.equal(isShown(space, 1), false);
  assert.equal(spaceHash(space), '');
});

test('A smaller window keeps the active thing', () => {
  let space = open(EMPTY_SPACE, 'atlas.html', {}, 3);
  space = open(space, 'music.html', { beside: true }, 3);
  space = open(space, 'study.html', {}, 3);
  assert.deepEqual(space.shown, [1, 2, 3]);
  assert.deepEqual(fitRoom(space, 2).shown, [1, 3]);
  assert.equal(roomFor(390), 2);
  assert.equal(roomFor(1600), 3);
});

test('Too many open things are refused, and none is lost', () => {
  let space = EMPTY_SPACE;
  for (const key of KEYS.slice(0, MAX_OPEN)) space = open(space, key);
  const result = openThing(space, { address: 'extra.html', key: 'extra.html' }, 2);
  assert.equal(result.full, true);
  assert.equal(result.space, space);
});

test('Links hold the shown things and refuse other websites', () => {
  const space = open(open(EMPTY_SPACE, 'games.html#chess'), 'music.html', { beside: true });
  assert.deepEqual(readHash(spaceHash(space)), { shown: ['music.html', 'games.html#chess'], waiting: [] });
  assert.deepEqual(readHash(linkTo(['atlas.html'], ['study.html']).slice(2)), { shown: ['atlas.html'], waiting: ['study.html'] });
  assert.equal(readHash('#votes'), null);
  assert.deepEqual(readHash('#open=%E0%A4%A'), { shown: [], waiting: [] }, 'a broken link opens nothing');
  for (const bad of ['https://evil.test/atlas.html', 'javascript:alert(1)', '//evil.test/atlas.html', 'api/session', 'nothing.html', 'https://']) {
    assert.equal(cleanAddress(bad, ORIGIN, PAGES), null, bad);
  }
  assert.equal(cleanAddress('./#town-square', ORIGIN, PAGES), 'index.html#town-square');
  assert.equal(cleanAddress('/games/godot/', ORIGIN, PAGES), 'games/godot/index.html');
});

test('Every page belongs to one thing', () => {
  assert.equal(thingKey('games.html', KEYS), 'games.html#chess');
  assert.equal(thingKey('games.html?together=abc#sudoku', KEYS), 'games.html#sudoku');
  assert.equal(thingKey('games.html#retroarch=play', KEYS), 'games.html#retroarch');
  assert.equal(thingKey('community.html#room=one', KEYS), 'community.html');
  assert.equal(thingKey('index.html#votes', KEYS), 'index.html#town-square');
  assert.equal(thingKey('books.html', KEYS), 'books.html');
});

test('Pairs use things from the list', () => {
  for (const pair of catalogue.pairs) {
    assert.equal(pair.length, 2);
    for (const address of pair) assert.ok(KEYS.includes(address), address);
  }
  for (const thing of catalogue.things) for (const tag of thing.tags) assert.ok(catalogue.tags[tag], tag);
});
