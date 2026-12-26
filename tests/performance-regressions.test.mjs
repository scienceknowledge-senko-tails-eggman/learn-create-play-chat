/*
 * What it does: Exercises browser behaviour with controlled storage, time and camera frames.
 * Branch: Create, Learn and Chat
 * Connects to: code-studio.js, learning-progress.js and voice.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL('../site/' + path, import.meta.url), 'utf8');
const ignore = () => {};

test('a burst of edits schedules one refresh and saves the last valid program on exit', () => {
  const source = read('workshop/code-studio.js');
  const events = {};
  const input = { addEventListener(name, listener) { events[name] = listener; } };
  let frames = 0;
  let saved;
  let warning;
  const context = {
    input, addEventListener: input.addEventListener, codeLoaded: true, language: 'python',
    files: {}, FILES_KEY: 'files', MAX_CODE: 20000, together: null,
    requestAnimationFrame: () => ++frames, refreshEditor: ignore,
    clearTimeout: ignore, setTimeout: () => 1, sparkle: ignore, bumpCombo: ignore, playSound: ignore,
    say(message) { warning = message; }, writeJson(key, files) { saved = files.python; },
  };
  runInNewContext(source.slice(source.indexOf('const SAVE_DELAY_MS'), source.indexOf('function measureFont')) +
    source.slice(source.indexOf("input.addEventListener('input'"), source.indexOf('function insertText')), context);
  for (const value of ['first', 'last', 'x'.repeat(20001)]) {
    input.value = value;
    events.input();
  }
  assert.equal(input.value, 'last');
  assert.ok(warning.includes('20,000'));
  assert.equal(frames, 1);
  assert.equal(saved, undefined);
  events.pagehide();
  assert.equal(saved, 'last');
});

test('lesson sync includes local completions and retains remote progress when storage is blocked', async () => {
  const source = read('explore/learning-progress.js');
  let sent;
  const context = {
    navigator: { onLine: false }, window: { addEventListener: ignore, dispatchEvent: ignore },
    Event, setInterval: ignore, lesson: 'stars',
    async request(path, body) {
      if (path === '/api/sync/progress') {
        sent = body.completed;
        return { completed: [['stars', 'video']] };
      }
    },
  };
  runInNewContext(source.slice(source.indexOf('const prefix')).replaceAll('export ', '') +
    "\nlessonIds = [lesson]; markLessonProgress(lesson, 'picture');", context);
  await context.syncOnce();
  assert.equal(JSON.stringify(sent), JSON.stringify([['stars', 'picture']]));
  assert.equal(context.lessonCompleted('stars', 'video'), true);
});

test('stopping a camera drops an unfinished frame and prevents overlapping encodes', async () => {
  let tick;
  let finish;
  let encodes = 0;
  const requests = [];
  const canvas = {
    getContext: () => ({ drawImage: ignore }),
    toBlob(callback) { finish = callback; encodes++; },
  };
  const video = { play: ignore, videoWidth: 320, videoHeight: 240, readyState: 2 };
  const context = {
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } },
    document: { createElement: name => name === 'video' ? video : canvas },
    setInterval(callback) { tick = callback; }, clearInterval: ignore,
    FileReader: class { readAsDataURL() { this.result = 'data:image/jpeg;base64,AAAA'; this.onload(); } },
  };
  const Room = runInNewContext(read('rooms/voice.js').replace('export class VoiceRoom', 'class VoiceRoom') + '\nVoiceRoom', context);
  const room = new Room(async path => { requests.push(path); return { camera: 1 }; }, { localCamera: ignore });
  await room.setCamera(true);
  const pending = tick();
  await tick();
  assert.equal(encodes, 1);
  room.stopCamera();
  finish({ size: 3 });
  await pending;
  assert.deepEqual(requests, ['/api/voice/camera']);
});

test('check-ins send the device and privacy choice only when they are new', async () => {
  const source = read('rooms/presence.js');
  const sent = [];
  let privacy = 'auto';
  let failNext = false;
  const context = {
    section: 'home', getPresencePrivacyMode: () => privacy,
    buildOutgoingDevicePayload: async () => ({ visible: true }),
    async request(path, data) {
      sent.push(path === '/api/session' ? 'session' : Object.keys(data).join(' '));
      if (path === '/api/presence' && failNext) { failNext = false; throw new Error('Session ended'); }
      return { total: 1 };
    },
  };
  runInNewContext(source.slice(source.indexOf("let savedDetails = ''"), source.indexOf('export async function updatePresence')), context);
  await context.sendPresence({});
  await context.sendPresence({ x: 1 });
  assert.deepEqual(sent.splice(0), ['session', 'section device privacyMode', 'section x']);
  privacy = 'anonymous';
  await context.sendPresence({});
  assert.deepEqual(sent.splice(0), ['session', 'section device privacyMode']);
  failNext = true;
  await assert.rejects(context.sendPresence({}));
  await context.sendPresence({});
  assert.deepEqual(sent, ['section', 'session', 'section device privacyMode']);
});

test('the player stops walking when a key is let go outside the page', () => {
  const source = read('rooms/commons.js');
  const listeners = {};
  let focused = null;
  const context = {
    window: { addEventListener(name, listener) { listeners[name] = listener; } },
    document: { get activeElement() { return focused; } },
    keysHeld: new Set(), avatarY: 0, jumpVelocity: 0, walkTarget: null, worldIsOnScreen: true, scheduleWalkSync: ignore,
  };
  runInNewContext(source.slice(source.indexOf('// Space presses the button'), source.indexOf('let worldIsOnScreen')), context);
  const press = (key, extra = {}) => listeners.keydown({ key, preventDefault: ignore, ...extra });
  press('w');
  assert.equal(context.keysHeld.size, 1);
  listeners.blur();
  assert.equal(context.keysHeld.size, 0);
  press('w');
  press('s', { metaKey: true });
  assert.equal(context.keysHeld.size, 0, 'a browser shortcut must not start or keep a walk');
  focused = { tagName: 'BUTTON', closest: () => true };
  press(' ');
  assert.equal(context.jumpVelocity, 0, 'Space presses the focused button instead');
  focused = null;
  press(' ');
  assert.ok(context.jumpVelocity > 0);
});

test('Room Hub visitors are counted while its 3D world is closed', () => {
  const source = read('rooms/presence.js');
  let worldIsClosed = true;
  let checkIns = 0;
  let newVisits = 0;
  let frames = [];
  const world = { closest: () => (worldIsClosed ? {} : null) };
  const openWorld = { closest: () => null };
  const context = {
    document: { hidden: false, querySelector: () => world, querySelectorAll: () => frames }, navigator: { onLine: true }, lastPingAt: 0,
    inSpace: false, whenShownChanges: ignore, startNewVisit() { newVisits++; },
    activatePage: ignore, refreshDetails: ignore,
    async updatePresence() { checkIns++; }, window: { addEventListener: ignore }, setTimeout: ignore, setInterval: ignore,
  };
  runInNewContext(source.slice(source.indexOf('// The server forgets a visitor')), context);
  context.pingIfVisible(true);
  assert.equal(checkIns, 1);
  worldIsClosed = false;
  context.pingIfVisible(true);
  assert.equal(checkIns, 1, 'the open world sends its own check-ins');
  worldIsClosed = true;
  frames = [{ contentDocument: { querySelector: () => openWorld } }];
  context.pingIfVisible(true);
  assert.equal(checkIns, 1, 'a world shown side by side also sends its own check-ins');
  frames = [];
  context.pingIfVisible(true);
  assert.deepEqual([checkIns, newVisits], [2, 1], 'the page takes over again with a newer visit');
  context.inSpace = true;
  context.pingIfVisible(true);
  assert.equal(checkIns, 2, 'a thing inside the space leaves the check-ins to the space');
});

// The part of presence.js that says goodbye, without the module words that a plain script cannot run.
function leaveCode(source) {
  return source.slice(source.indexOf('let hasLeft'), source.indexOf('function isAnyRosterOpen')).replaceAll('export function', 'function');
}

test('a suspended phone leaves immediately and reopens with a newer visit', async () => {
  const source = read('rooms/presence.js');
  const events = {};
  const sent = [];
  const resumed = [];
  const listen = (name, callback) => { events[name] = callback; };
  const context = {
    document: { hidden: false, addEventListener: listen },
    window: { addEventListener: listen },
    navigator: { onLine: true, sendBeacon(path, body) { sent.push({ path, body }); return true; } },
    section: 'home', inSpace: false, Blob, performance: { timeOrigin: 1000, now: () => 500 },
    syncRosterLiveRefresh: ignore, savedDetails: 'saved',
    updatePresence: () => { resumed.push(true); return Promise.resolve(); },
  };
  const state = leaveCode(source);
  const eventsCode = source.slice(source.indexOf('function pausePage'), source.indexOf('// The server forgets'));
  runInNewContext(state + eventsCode + '\nhasLeft = false;', context);
  context.document.hidden = true;
  events.visibilitychange();
  assert.equal(sent.length, 1);
  events.pagehide();
  events.freeze();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].path, '/api/presence');
  assert.equal(sent[0].body.type, 'application/json');
  const leave = JSON.parse(await sent[0].body.text());
  assert.equal(leave.leave, true);
  events.pageshow();
  assert.equal(resumed.length, 0);
  context.document.hidden = false;
  events.visibilitychange();
  events.pageshow();
  assert.equal(resumed.length, 1);
  assert.ok(runInNewContext('visit', context) > leave.visit);
});

test('an app that is closing sends its own leave message and waits for the answer', async () => {
  const source = read('rooms/presence.js');
  let answer;
  const sent = [];
  const context = {
    document: { hidden: false }, window: {}, URL, location: { origin: 'https://example.test' },
    navigator: { onLine: true, sendBeacon: () => true },
    section: 'home', Blob, performance: { timeOrigin: 1000, now: () => 500 }, syncRosterLiveRefresh: ignore,
    fetch(url, options) { sent.push(JSON.parse(options.body)); return new Promise(resolve => { answer = resolve; }); },
  };
  const state = leaveCode(source);
  runInNewContext(state + '\nhasLeft = false; sendLeaveSignal();', context);
  let finished = false;
  const leaving = context.window.lcpcLeavePage().then(() => { finished = true; });
  assert.equal(sent.length, 1, 'the page already said goodbye, but that message may be lost');
  assert.equal(sent[0].leave, true);
  await Promise.resolve();
  assert.equal(finished, false);
  answer();
  await leaving;
  assert.equal(runInNewContext('pagePaused', context), true);
});

test('with reduced motion the 3D world is only drawn again after a change', () => {
  const source = read('rooms/commons.js');
  let drawings = 0;
  const legs = [{ rotation: {} }, { rotation: {} }];
  const context = {
    Math, requestAnimationFrame: ignore, motionIsReduced: () => true, SHORTEST_FRAME_MS: 0, lastFrameTime: 0, clock: 0,
    keysHeld: new Set(), walkTarget: null, position: { x: 0, y: 0 }, jumpVelocity: 0, avatarY: 0, remote: new Map(),
    THREE: { MathUtils: { clamp: value => value, lerp: (from, to, share) => from + (to - from) * share } },
    view: { focus: ignore, render: () => { drawings += 1; } },
    worldRefs: { selfAvatar: { rotation: {}, position: { set: ignore }, userData: { legs } }, stars: [], targetRing: {} },
  };
  runInNewContext(source.slice(source.indexOf('let worldIsOnScreen'), source.indexOf('// The world rests while'))
    .replace('worldIsOnScreen = false', 'worldIsOnScreen = true'), context);
  let now = 0;
  const drawnIn = frames => {
    const before = drawings;
    for (let i = 0; i < frames; i++) context.animateWorld(now += 50);
    return drawings - before;
  };
  assert.equal(drawnIn(10), 1, 'a still world is drawn once');
  context.keysHeld.add('w');
  assert.equal(drawnIn(10), 10, 'walking is drawn');
  context.keysHeld.clear();
  assert.equal(drawnIn(10), 1, 'the last step is drawn once');
  context.remote.set('friend', { position: { x: 0, z: 0 }, userData: { targetPos: { x: 3, z: 0 } } });
  assert.ok(drawnIn(200) < 100, 'another player stops being drawn after arriving');
});

test('the online list keeps its buttons while it refreshes', () => {
  const source = read('rooms/presence.js');
  const makeNode = tag => ({
    tag, children: [], dataset: {}, listeners: {},
    setAttribute: ignore, addEventListener: ignore,
    append(...items) { for (const item of items) { item.parentNode = this; this.children.push(item); } },
    replaceChildren(...items) { this.children = []; this.append(...items); },
    contains(item) { return this === item || this.children.some(child => child.contains?.(item)); },
    querySelector(selector) {
      return this.children.map(child => ('[data-choice="' + child.dataset.choice + '"]' === selector ? child
        : child.querySelector(selector))).find(Boolean);
    },
    focus() { document.activeElement = this; },
  });
  const document = { createElement: makeNode, activeElement: null };
  let privacy = 'guest';
  const context = { document, t: text => text, getPresencePrivacyMode: () => privacy, WeakMap, JSON,
    SECTION_LABELS: {}, describeDevice: () => '', setPresencePrivacyMode: ignore };
  runInNewContext(source.slice(source.indexOf('function kindBadgeInfo'), source.indexOf('function positionHeaderPanel')), context);
  const panel = makeNode('div');
  const presence = kind => ({ total: 1, visitors: [{ label: 'Sam', kind }], viewer: { kind } });
  context.renderRosterInto(panel, presence('guest'));
  const [header, people] = panel.children;
  const [list] = people.children;
  const button = panel.querySelector('[data-choice="anonymous"]');
  button.focus();
  context.renderRosterInto(panel, presence('guest'));
  assert.equal(panel.children[0], header);
  assert.equal(people.children[0], list, 'nothing changed, so nothing is rebuilt');
  assert.equal(document.activeElement, button);
  privacy = 'anonymous';
  context.renderRosterInto(panel, presence('anonymous'));
  assert.notEqual(document.activeElement, button);
  assert.equal(document.activeElement.dataset.choice, 'anonymous', 'the new button gets the focus back');
  assert.ok(panel.contains(document.activeElement));
});

test('a voice room waits longer after each failed try', async () => {
  const source = read('rooms/voice.js');
  const waits = [];
  const context = { setTimeout: (action, wait) => { waits.push(wait); } };
  runInNewContext(source.slice(source.indexOf('const POLL_MS')).replace('export class VoiceRoom', 'VoiceRoom = class'), context);
  let isOffline = true;
  const answer = { peers: [], frames: [], cameras: [], captions: [] };
  const callbacks = { connectionError: ignore, participants: ignore, cameras: ignore, captions: ignore };
  const room = new context.VoiceRoom(async () => { if (isOffline) throw new Error('offline'); return answer; }, callbacks);
  for (let i = 0; i < 8; i++) await room.poll();
  assert.ok(waits.every((wait, i) => i === 0 || wait >= waits[i - 1]));
  assert.equal(waits.at(-1), 5000);
  isOffline = false;
  await room.poll();
  assert.equal(waits.at(-1), 115);
});

test('drawing on the whiteboard does not repaint the finished marks', () => {
  const source = read('workshop/board.js');
  let paintedMarks = 0;
  let boardOptions;
  const context = {
    BOARD_WIDTH: 1600, BOARD_HEIGHT: 1000, t: text => text,
    document: { createElement: () => ({ setAttribute: ignore, addEventListener: ignore, getContext: () => ({ drawImage: ignore }) }) },
    paintBoard(canvas, marks) { paintedMarks += marks.length; }, paintMark() { paintedMarks += 1; },
    createBrushes(options) { boardOptions = options; return {}; },
  };
  runInNewContext(source.slice(source.indexOf('/* A full whiteboard editor.')).replace('export ', ''), context);
  const marks = Array.from({ length: 500 }, (_, i) => ({ id: i }));
  context.createBoardEditor({ append: ignore }, { marks, onChange: ignore });
  assert.equal(paintedMarks, 500);
  for (let i = 0; i < 10; i++) boardOptions.onPreview({ id: 'new' });
  assert.equal(paintedMarks, 510, 'only the new line is drawn while drawing');
  boardOptions.onPreview(null);
  boardOptions.setMarks([...marks, { id: 'new' }]);
  assert.equal(paintedMarks, 511);
  boardOptions.setMarks(marks.slice(1));
  assert.equal(paintedMarks, 1010, 'removing a mark paints the board again');
});
