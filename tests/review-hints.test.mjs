import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { uploadApk } from '../deploy/vercel/apk-upload.js';
import { COLUMNS, heldMoves } from '../pillars/play/games/block-battle-rules.js';
import { Chess } from '../pillars/play/games/chess-engine.js';
import { computerMove } from '../pillars/play/games/chess-ai.js';
import { fadeTimes, writeWave } from '../pillars/create/studio-sound.js';

test('held keys keep their cadence without replaying hours of moves', () => {
  assert.equal(heldMoves(undefined, 100, 45), null);
  assert.equal(heldMoves(110, 100, 45), null);
  assert.deepEqual(heldMoves(100, 145, 45), { moves: 2, next: 190 });
  const later = heldMoves(100, 3600000, 45);
  assert.equal(later.moves, COLUMNS);
  assert.ok(later.next > 3600000 && later.next <= 3600045);
});

test('the chess search takes a forced mate and restores the position', () => {
  const game = new Chess();
  for (const move of ['f3', 'e5', 'g4']) game.move(move);
  const before = game.fen();
  const result = computerMove(game);
  assert.equal(result.san, 'Qh4#');
  assert.equal(game.fen(), before);
});

test('short audio fades meet at the midpoint and exports preserve stereo sample order', async () => {
  assert.deepEqual(fadeTimes({ start: 1, length: 2, fade: 3 }, 1, 3), [2, 3]);
  assert.deepEqual(fadeTimes({ start: 1, length: 4, fade: 1 }, 2, 5), [4, 5]);
  const sound = writeWave({ numberOfChannels: 2, length: 2, sampleRate: 44100,
    getChannelData: channel => channel ? [0, 1] : [-1, 0.5] });
  const samples = new DataView(await sound.arrayBuffer());
  assert.deepEqual([44, 46, 48, 50].map(offset => samples.getInt16(offset, true)), [-32767, 0, 16383, 32767]);
});

test('section counts keep icons and reuse badges, even when a visitor has two tabs', () => {
  const source = readFileSync('pillars/chat/presence.js', 'utf8');
  let badge;
  let summaries = 0;
  const link = { dataset: {}, href: 'https://example.org/', querySelector: () => badge,
    get textContent() { return 'Home'; }, append: item => { badge = item; } };
  const context = { document: { querySelectorAll: () => [link], createElement: () => ({ setAttribute() {}, remove() { badge = null; } }) },
    URL, sectionFromPath: () => 'home', visitorLocations: visitor => visitor.locations,
    visitorSummaryText() { summaries++; return 'Sam'; } };
  runInNewContext(source.slice(source.indexOf('function renderSectionCounts'), source.indexOf('function refreshDetails')), context);
  const presence = { sections: { home: 1 }, visitors: [{ locations: [{ section: 'home' }, { section: 'home' }, { section: 'games' }] }] };
  context.renderSectionCounts(presence);
  assert.equal(badge.title, 'Sam');
  assert.equal(summaries, 1);
  const original = badge;
  context.renderSectionCounts(presence);
  assert.equal(badge, original);
  context.renderSectionCounts({ sections: {} });
  assert.equal(badge, null);
});

function installSocket(context) {
  let socket;
  class UploadSocket extends EventTarget {
    sent = [];
    bufferedAmount = 0;
    constructor() { super(); socket = this; }
    send(data) { this.sent.push(data); }
    close() { this.closed = true; }
  }
  const original = globalThis.WebSocket;
  globalThis.WebSocket = UploadSocket;
  context.after(() => { globalThis.WebSocket = original; });
  return () => socket;
}

test('upload deadline works before connection and while waiting on a full queue', async context => {
  const current = installSocket(context);
  context.mock.timers.enable({ apis: ['setTimeout'] });
  for (const opened of [false, true]) {
    const answer = uploadApk('wss://example.org', 'test', new Blob(['file']), () => {});
    const socket = current();
    socket.bufferedAmount = 2000000;
    if (opened) socket.dispatchEvent(new Event('open'));
    context.mock.timers.tick(180000);
    await assert.rejects(answer, /too long/);
    assert.ok(socket.closed);
    assert.deepEqual(socket.sent, opened ? ['test'] : []);
  }
});

test('successful upload sends the file and closes after the install reply', async context => {
  const current = installSocket(context);
  const answer = uploadApk('wss://example.org', 'test', new Blob(['file']), () => {});
  const socket = current();
  socket.dispatchEvent(new Event('open'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(new TextDecoder().decode(socket.sent[1]), 'file');
  assert.equal(socket.sent.at(-1), 'done');
  socket.dispatchEvent(new MessageEvent('message', { data: '{"installed":true}' }));
  assert.deepEqual(await answer, { installed: true });
  assert.ok(socket.closed);
});
