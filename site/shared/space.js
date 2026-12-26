/*
 * Shared Core — The space
 * What it does: Keeps several things open at once, side by side or one at a time. Each thing is a page in its own frame.
 * A thing that waits stays open, so games, calls and music never stop when people look at something else.
 * Branch: main
 * Connects to: ./space-state.js, ./space.css, ./workspace.js, ./presence.js, ../home/index.html
 */
import { t } from './i18n.js';
import { inSpace, SHOWN_CHANGED } from './pane.js';
import { showPlace } from './presence.js';
import {
  changeView, cleanAddress, closeThing, EMPTY_SPACE, fitRoom, goHome, isShown, linkTo, MAX_OPEN,
  openThing, readHash, roomFor, showThing, spaceHash, thingKey,
} from './space-state.js';

// workspace.js opens the list of things when it hears this.
export const PICK_THING = 'life-in-play:pick';
export const FOCUS_CHANGED = 'life-in-play:focus';

const WAITING_KEY = 'lcpc:space-waiting';
const LAST_KEY = 'lcpc:space-last';
const SHARE_KEY = 'lcpc:space-share';
// The first of two things takes between a quarter and three quarters of the room.
const SMALLEST_SHARE = 25;
const LARGEST_SHARE = 75;
const SHARE_STEP = 5;

const root = document.documentElement;
const panes = inSpace ? null : document.getElementById('space-panes');
const tabs = document.getElementById('space-tabs');
const homeLink = document.getElementById('space-home');
const viewSwitch = document.getElementById('space-view');
const notice = document.getElementById('space-notice');
const bar = document.querySelector('.workspace-bar');
const menuLinks = [...document.querySelectorAll('#workspace-sidebar [data-thing]')];
const knownKeys = menuLinks.map(link => link.dataset.thing);
const pages = new Set((document.getElementById('workspace-sidebar')?.dataset.pages || '').split(' '));
const homeTitle = document.title;

const frames = new Map();
let space = EMPTY_SPACE;
let viewBeforeFocus = null;
let share = 50;

const clean = address => cleanAddress(address, location.origin, pages);
const pageOf = address => address.split(/[?#]/)[0];
const menuLinkFor = key => menuLinks.find(link => link.dataset.thing === key);

function read(storage, key) {
  try { return JSON.parse(storage.getItem(key)); } catch { return null; }
}
function write(storage, key, value) {
  try { storage.setItem(key, JSON.stringify(value)); } catch { /* The space still works until the page closes. */ }
}

/* ---------- Names and small parts ---------- */

function nameOf(thing) {
  const link = menuLinkFor(thing.key);
  if (link) return link.dataset.label;
  // Pages without their own menu entry, like "3D books", tell their name in the title.
  const title = innerDocument(thing.id)?.title || '';
  return title.split(' · ').pop() || pageOf(thing.address);
}

function makeButton(label, className, onPress) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.setAttribute('aria-label', label);
  button.title = label;
  button.addEventListener('click', onPress);
  return button;
}

function nameParts(thing) {
  const words = document.createElement('span');
  words.textContent = nameOf(thing);
  const icon = menuLinkFor(thing.key)?.querySelector('.place-icon')?.cloneNode(true);
  return icon ? [icon, words] : [words];
}

function closeButton(thing, className) {
  const button = makeButton(t('Close {thing}', { thing: nameOf(thing) }), className, () => change(closeThing(space, thing.id)));
  button.textContent = '×';
  return button;
}

/* ---------- The frames ---------- */

// A frame that went to another website cannot be read. Then this returns null.
function innerDocument(id) {
  try { return frames.get(id)?.frame.contentDocument || null; } catch { return null; }
}

function addressInFrame(id) {
  const { location: place } = innerDocument(id)?.defaultView || {};
  return place && place.href !== 'about:blank' ? clean(place.href) : null;
}

function noteAddress(id) {
  const address = addressInFrame(id);
  const thing = space.things.find(item => item.id === id);
  if (!address || !thing || address === thing.address) return;
  const key = thingKey(address, knownKeys);
  space = { ...space, things: space.things.map(item => (item.id === id ? { ...item, address, key } : item)) };
  draw();
  if (!space.home) history.replaceState(null, '', spaceHash(space));
}

function isPlainClick(event) {
  return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/** A link to another thing opens it as its own thing, so the page with the link stays open too. */
function followLink(event, page) {
  if (!isPlainClick(event)) return;
  const link = event.target.closest?.('a[href]');
  if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
  const address = clean(link.href);
  if (!address || address.includes('#open=')) return;
  if (address === 'index.html') {
    event.preventDefault();
    change(goHome(space));
  } else if (link.dataset.thing || pageOf(address) !== page) {
    event.preventDefault();
    open(address);
  }
}

function passKeyOn(event) {
  const findsThings = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
  const leavesFocus = event.key === 'Escape' && !event.defaultPrevented && root.hasAttribute('data-focus-mode');
  if (!findsThings && !leavesFocus) return;
  event.preventDefault();
  const { key, metaKey, ctrlKey } = event;
  document.dispatchEvent(new KeyboardEvent('keydown', { key, metaKey, ctrlKey, bubbles: true }));
}

function connectFrame(id) {
  const page = innerDocument(id);
  if (!page) return;
  const inner = page.defaultView;
  inner.addEventListener('hashchange', () => noteAddress(id));
  inner.addEventListener('click', event => followLink(event, pageOf(addressInFrame(id) || '')));
  inner.addEventListener('keydown', passKeyOn);
  inner.addEventListener('focus', () => activate(id));
  tellFrame(id);
  noteAddress(id);
}

function tellFrame(id) {
  const page = innerDocument(id);
  if (!page) return;
  const shown = isShown(space, id);
  if (page.documentElement.hasAttribute('data-waiting') === !shown) return;
  page.documentElement.toggleAttribute('data-waiting', !shown);
  page.defaultView.dispatchEvent(new CustomEvent(SHOWN_CHANGED, { detail: shown }));
}

function makePane(thing) {
  const pane = document.createElement('section');
  pane.className = 'space-pane';
  const head = document.createElement('header');
  head.className = 'space-pane-head';
  const frame = document.createElement('iframe');
  frame.className = 'space-frame';
  // boot-appearance.js knows by this name that the page is inside the space.
  frame.name = 'life-in-play:' + thing.id;
  frame.allow = 'microphone; camera; display-capture; fullscreen; autoplay; clipboard-write; gamepad';
  frame.src = './' + thing.address.replace(/^index\.html/, '');
  frame.addEventListener('load', () => connectFrame(thing.id));
  pane.append(head, frame);
  panes.append(pane);
  frames.set(thing.id, { pane, head, frame });
}

/* ---------- The line between two things ---------- */

const divider = document.createElement('div');
divider.className = 'space-divider';
divider.tabIndex = 0;
divider.setAttribute('role', 'separator');
divider.setAttribute('aria-label', t('Change the size of both things'));

function setShare(value) {
  share = Math.min(LARGEST_SHARE, Math.max(SMALLEST_SHARE, Math.round(value)));
  panes.style.setProperty('--first-share', share + 'fr');
  panes.style.setProperty('--second-share', 100 - share + 'fr');
  divider.setAttribute('aria-valuenow', share);
  divider.setAttribute('aria-valuemin', SMALLEST_SHARE);
  divider.setAttribute('aria-valuemax', LARGEST_SHARE);
}

function isStacked() {
  return getComputedStyle(panes).getPropertyValue('--stacked').trim() === '1';
}

function connectDivider() {
  setShare(Number(read(localStorage, SHARE_KEY)) || share);
  divider.addEventListener('pointerdown', event => {
    divider.setPointerCapture(event.pointerId);
    panes.toggleAttribute('data-resizing', true);
  });
  divider.addEventListener('pointermove', event => {
    if (!divider.hasPointerCapture(event.pointerId)) return;
    const area = panes.getBoundingClientRect();
    const across = (event.clientX - area.left) / area.width * 100;
    const down = (event.clientY - area.top) / area.height * 100;
    const fromStart = root.dir === 'rtl' ? 100 - across : across;
    setShare(isStacked() ? down : fromStart);
  });
  divider.addEventListener('lostpointercapture', () => {
    panes.toggleAttribute('data-resizing', false);
    write(localStorage, SHARE_KEY, share);
  });
  divider.addEventListener('keydown', event => {
    const forward = root.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const back = root.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    const steps = { [forward]: SHARE_STEP, ArrowDown: SHARE_STEP, [back]: -SHARE_STEP, ArrowUp: -SHARE_STEP };
    if (!Object.hasOwn(steps, event.key)) return;
    event.preventDefault();
    setShare(share + steps[event.key]);
    write(localStorage, SHARE_KEY, share);
  });
}

/* ---------- Drawing ---------- */

function drawTabs() {
  tabs.replaceChildren(...space.things.map(thing => {
    const tab = document.createElement('div');
    tab.className = 'space-tab';
    const shown = isShown(space, thing.id);
    tab.toggleAttribute('data-shown', shown);
    const button = makeButton(nameOf(thing), 'space-tab-name', () => change(showThing(space, thing.id, roomFor(innerWidth))));
    button.setAttribute('aria-pressed', String(shown));
    button.append(...nameParts(thing));
    tab.append(button, closeButton(thing, 'space-tab-close'));
    return tab;
  }));
  tabs.querySelector('[data-shown]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function drawPane(thing, place) {
  const { pane, head } = frames.get(thing.id);
  const shown = isShown(space, thing.id);
  pane.hidden = !shown;
  pane.style.order = place * 2;
  pane.setAttribute('aria-label', nameOf(thing));
  pane.toggleAttribute('data-active', thing.id === space.active);
  const onlyThis = makeButton(t('Show only {thing}', { thing: nameOf(thing) }), 'space-pane-button', () => {
    change(changeView({ ...space, active: thing.id }, 'one', roomFor(innerWidth)));
  });
  onlyThis.textContent = '⤢';
  const name = document.createElement('strong');
  name.append(...nameParts(thing));
  head.replaceChildren(name, onlyThis, closeButton(thing, 'space-pane-button'));
  tellFrame(thing.id);
}

function draw() {
  for (const [id, { pane }] of frames) {
    if (space.things.some(thing => thing.id === id)) continue;
    pane.remove();
    frames.delete(id);
  }
  const isOpen = !space.home && space.shown.length > 0;
  root.toggleAttribute('data-space-open', isOpen);
  panes.hidden = !isOpen;
  const shown = space.things.filter(thing => isShown(space, thing.id));
  for (const thing of shown) if (!frames.has(thing.id)) makePane(thing);
  for (const thing of space.things) if (frames.has(thing.id)) drawPane(thing, shown.indexOf(thing));
  panes.dataset.count = shown.length;
  divider.hidden = shown.length !== 2;
  drawTabs();

  viewSwitch.hidden = !space.things.length;
  for (const button of viewSwitch.children) button.setAttribute('aria-pressed', String(button.dataset.view === space.view));
  if (isOpen) homeLink.removeAttribute('aria-current');
  else homeLink.setAttribute('aria-current', 'page');
  const active = space.things.find(thing => thing.id === space.active);
  document.title = isOpen && active ? `${nameOf(active)} · Life in Play` : homeTitle;
  showPlace(isOpen && active ? pageOf(active.address) : '');
}

function save() {
  const waiting = space.things.map(thing => thing.address);
  write(sessionStorage, WAITING_KEY, { waiting, view: space.view });
  if (!space.home) write(localStorage, LAST_KEY, space.things.filter(thing => isShown(space, thing.id)).map(thing => thing.address));
}

/** Every change goes through here: draw it, remember it, and give the back button a step. */
function change(next, { addStep = true } = {}) {
  space = fitRoom(next, roomFor(innerWidth));
  draw();
  save();
  const hash = spaceHash(space);
  if (addStep && hash !== location.hash && (hash || location.hash.startsWith('#open='))) {
    history.pushState(null, '', hash || location.pathname + location.search);
  }
}

function activate(id) {
  if (space.active === id || !isShown(space, id)) return;
  change({ ...space, active: id }, { addStep: false });
}

function open(address, options) {
  const key = thingKey(address, knownKeys);
  if (menuLinkFor(key)?.hasAttribute('data-own-window')) {
    window.open('./' + address, '_blank', 'noopener');
    return;
  }
  const wasOpen = space.things.find(thing => thing.key === key);
  const result = openThing(space, { address, key }, roomFor(innerWidth), options);
  notice.textContent = result.full ? t('You have {count} things open. Close one first.', { count: MAX_OPEN }) : '';
  if (result.full) return;
  change(result.space);
  const { frame } = frames.get(result.id);
  // A link can point to one place inside a thing that is open already, like one room.
  if (wasOpen && address !== key && address !== addressInFrame(result.id)) {
    frame.contentWindow.location.assign('./' + address.replace(/^index\.html/, ''));
  }
  frame.focus();
}

// The outer page follows links from its frames, so a page inside the space opens things with a link.
function pressLink(address) {
  const link = document.createElement('a');
  link.href = './' + address;
  document.body.append(link);
  link.click();
  link.remove();
}

/** Opens a thing from anywhere: inside the space, or from a page that people opened on its own. */
export function openAddress(address, options) {
  const target = clean(address);
  if (!target) location.assign(address);
  else if (inSpace) pressLink(target);
  else if (panes) open(target, options);
  else if (menuLinkFor(target)?.hasAttribute('data-own-window')) location.assign('./' + target);
  else {
    const here = clean(location.href);
    location.assign(options?.beside ? linkTo([here, target]) : linkTo([target], [here]));
  }
}

function applyHash() {
  const asked = readHash(location.hash);
  if (!asked) {
    if (!space.home) change(goHome(space), { addStep: false });
    return;
  }
  const shown = asked.shown.map(clean).filter(Boolean);
  if (!shown.length) return;
  let next = { ...space, view: 'one' };
  const add = address => {
    next = openThing(next, { address, key: thingKey(address, knownKeys) }, roomFor(innerWidth)).space;
  };
  asked.waiting.map(clean).filter(Boolean).forEach(add);
  add(shown[0]);
  if (shown.length > 1) next = { ...next, view: 'beside' };
  const first = next.active;
  shown.slice(1).forEach(add);
  change({ ...next, active: first ?? next.active }, { addStep: false });
}

function pressView(view) {
  if (!panes) {
    if (view === 'beside') window.dispatchEvent(new CustomEvent(PICK_THING, { detail: { beside: true } }));
    return;
  }
  change({ ...changeView(space, view, roomFor(innerWidth)), home: false });
  // One thing cannot stand beside nothing, so people choose the second one.
  if (view === 'beside' && space.shown.length < 2) window.dispatchEvent(new CustomEvent(PICK_THING, { detail: { beside: true } }));
}

function offerToContinue() {
  const place = document.getElementById('space-continue');
  const last = (read(localStorage, LAST_KEY) || []).map(address => clean(String(address))).filter(Boolean);
  if (!place || !last.length || space.things.length) return;
  place.href = linkTo(last);
  const names = last.map(address => menuLinkFor(thingKey(address, knownKeys))?.dataset.label).filter(Boolean);
  if (!names.length) return;
  place.querySelector('small').textContent = names.join(' + ');
  place.hidden = false;
}

function startSpace() {
  panes.append(divider);
  connectDivider();
  const saved = read(sessionStorage, WAITING_KEY);
  for (const address of saved?.waiting || []) {
    const target = clean(String(address));
    if (target) space = openThing(space, { address: target, key: thingKey(target, knownKeys) }, roomFor(innerWidth)).space;
  }
  space = { ...goHome(space), view: saved?.view === 'beside' ? 'beside' : 'one' };
  offerToContinue();
  applyHash();
  if (space.home) draw();

  homeLink.addEventListener('click', event => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    change(goHome(space));
    window.scrollTo(0, 0);
  });
  document.addEventListener('click', event => followLink(event, 'index.html'));
  window.addEventListener('popstate', applyHash);
  window.addEventListener('hashchange', () => { if (readHash(location.hash)) applyHash(); });
  window.addEventListener('resize', () => {
    const fitted = fitRoom(space, roomFor(innerWidth));
    if (fitted !== space) change(fitted, { addStep: false });
  });
  // Pages from other websites inside a frame tell nothing, but the browser moves the focus to that frame.
  window.addEventListener('blur', () => setTimeout(() => {
    for (const [id, { frame }] of frames) if (document.activeElement === frame) activate(id);
  }));
  window.addEventListener(FOCUS_CHANGED, event => {
    if (event.detail && space.things.length) {
      viewBeforeFocus = space.view;
      change(changeView(space, 'one', roomFor(innerWidth)), { addStep: false });
    } else if (!event.detail && viewBeforeFocus) {
      change({ ...changeView(space, viewBeforeFocus, roomFor(innerWidth)), home: space.home }, { addStep: false });
      viewBeforeFocus = null;
    }
  });
}

for (const link of menuLinks) link.dataset.label ||= link.textContent.trim();
for (const button of viewSwitch?.children || []) button.addEventListener('click', () => pressView(button.dataset.view));
if (panes && bar) startSpace();
