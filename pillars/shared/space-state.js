/*
 * Shared Core — Space rules
 * What it does: Knows which things are open, which ones people can see now, and which ones wait. No page code.
 * Branch: main
 * Connects to: ./space.js, ../things.json, tests/space.test.mjs
 */

// More open things than this would slow phones down.
export const MAX_OPEN = 8;
// Each thing needs about this much room next to another one.
const THIRD_THING_WIDTH = 1500;
const ADDRESS_MARK = '#open=';
const WAITING_MARK = '&waiting=';

export const EMPTY_SPACE = Object.freeze({ things: [], shown: [], active: null, view: 'one', home: true, nextId: 1 });

/** How many things fit side by side. */
export function roomFor(width) {
  return width >= THIRD_THING_WIDTH ? 3 : 2;
}

/**
 * Gives an address one spelling, like "games.html#chess". Returns null for anything that is not a page of this site.
 * `pages` holds the names of all pages that may open inside the space.
 */
export function cleanAddress(address, origin, pages) {
  let url;
  try { url = new URL(address, origin + '/'); } catch { return null; }
  if (url.origin !== origin) return null;
  let page = url.pathname.slice(1);
  if (!page || page.endsWith('/')) page += 'index.html';
  return pages.has(page) ? page + url.search + url.hash : null;
}

/** Two addresses with the same key are the same thing. Every game counts as its own thing. */
export function thingKey(address, knownKeys) {
  const [page] = address.split(/[?#]/);
  const hash = address.includes('#') ? address.slice(address.indexOf('#')) : '';
  // A room invite after the name, like "#chess=code", still belongs to chess.
  const exact = page + hash.split('=')[0];
  if (knownKeys.includes(exact)) return exact;
  if (knownKeys.includes(page)) return page;
  return knownKeys.find(key => key.startsWith(page + '#')) || page;
}

export function isShown(space, id) {
  return !space.home && space.shown.includes(id);
}

/** Puts a thing in front. Things that no longer fit go on waiting, and nothing closes. */
export function showThing(space, id, room) {
  const next = { ...space, active: id, home: false };
  if (space.view === 'one') return { ...next, shown: [id] };
  if (space.shown.includes(id)) return next;
  const shown = [...space.shown];
  if (shown.length >= room) {
    const leaving = shown.filter(other => other !== space.active).pop() ?? shown[0];
    shown.splice(shown.indexOf(leaving), 1);
  }
  return { ...next, shown: inOpenOrder(space, [...shown, id]) };
}

// The things stand in the same order as their buttons in the bar.
function inOpenOrder(space, ids) {
  return space.things.map(thing => thing.id).filter(id => ids.includes(id));
}

/** Opens a thing, or goes back to it when it is open already. `full` is true when too many things are open. */
export function openThing(space, { address, key }, room, { beside = false } = {}) {
  const start = beside && space.shown.length ? { ...space, view: 'beside' } : space;
  const open = space.things.find(thing => thing.key === key);
  if (open) return { space: showThing(start, open.id, room), id: open.id, full: false };
  if (space.things.length >= MAX_OPEN) return { space, id: null, full: true };
  const id = space.nextId;
  const added = { ...start, nextId: id + 1, things: [...space.things, { id, address, key }] };
  return { space: showThing(added, id, room), id, full: false };
}

export function closeThing(space, id) {
  const things = space.things.filter(thing => thing.id !== id);
  let shown = space.shown.filter(other => other !== id);
  // With one thing on screen, the thing next to it in the bar takes its place.
  if (!shown.length && things.length) {
    const place = space.things.findIndex(thing => thing.id === id);
    shown = [things[Math.min(place, things.length - 1)].id];
  }
  const active = shown.includes(space.active) ? space.active : shown[shown.length - 1] ?? null;
  return { ...space, things, shown, active, home: space.home || !things.length };
}

/** Changes between one thing and side by side. Side by side brings back a waiting thing when there is one. */
export function changeView(space, view, room) {
  if (view === 'one') return { ...space, view, shown: space.active === null ? [] : [space.active] };
  const next = { ...space, view };
  const waiting = space.things.filter(thing => !space.shown.includes(thing.id)).pop();
  if (space.shown.length !== 1 || !waiting) return next;
  return { ...showThing(next, waiting.id, room), active: space.active, home: space.home };
}

/** Fewer things fit after a window gets smaller or a phone turns. The active thing always stays. */
export function fitRoom(space, room) {
  if (space.shown.length <= room) return space;
  const others = space.shown.filter(id => id !== space.active).slice(0, room - 1);
  return { ...space, shown: inOpenOrder(space, [space.active, ...others]) };
}

export function goHome(space) {
  return { ...space, home: true };
}

const packed = things => things.map(thing => encodeURIComponent(thing.address)).join(',');

/** The part after the # in the address bar, so a reload, a bookmark and the back button all work. */
export function spaceHash(space) {
  if (space.home || !space.shown.length) return '';
  const shown = space.things.filter(thing => space.shown.includes(thing.id));
  // The active thing comes first.
  shown.sort((first, second) => (second.id === space.active) - (first.id === space.active));
  return ADDRESS_MARK + packed(shown);
}

/** Reads "#open=first,second&waiting=third". Returns null when the hash is about something else. */
export function readHash(hash) {
  if (!hash.startsWith(ADDRESS_MARK)) return null;
  const [shown, waiting = ''] = hash.slice(ADDRESS_MARK.length).split(WAITING_MARK);
  const unpack = text => text.split(',').filter(Boolean).slice(0, MAX_OPEN).flatMap(part => {
    try { return [decodeURIComponent(part)]; } catch { return []; }
  });
  return { shown: unpack(shown), waiting: unpack(waiting) };
}

export function linkTo(shown, waiting = []) {
  const list = addresses => addresses.map(encodeURIComponent).join(',');
  return './' + ADDRESS_MARK + list(shown) + (waiting.length ? WAITING_MARK + list(waiting) : '');
}
