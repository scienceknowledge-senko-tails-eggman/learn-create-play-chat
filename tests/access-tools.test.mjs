/*
 * What it does: Exercises accessibility controls without starting physical sensors.
 * Branch: main
 * Connects to: pillars/shared/access-tools.js
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync('pillars/shared/access-tools.js', 'utf8');
function setup() {
  const events = {};
  const buttons = [];
  const calls = [];
  const makeNode = () => ({
    append() {}, setAttribute() {}, getAttribute() {}, contains: () => false,
    matches: () => false, focus() {}, closest: () => null,
    addEventListener(name, listener) { this[name] = listener; },
  });
  const opener = makeNode();
  const document = {
    activeElement: makeNode(), documentElement: makeNode(), body: makeNode(),
    getElementById: () => opener,
    addEventListener(name, listener) { events[name] = listener; },
    createElement(name) {
      const node = makeNode();
      if (name === 'button') buttons.push(node);
      return node;
    },
  };
  const context = {
    document, window: { addEventListener() {}, scrollBy: (...values) => calls.push(values) },
    innerHeight: 600, clearTimeout, t: text => text,
    SpeechRecognition: class {
      start() { calls.push('voice'); context.listener = this; }
      abort() { calls.push('abort'); }
    },
    navigator: { mediaDevices: { getUserMedia() {
      calls.push('camera');
      return new Promise(resolve => { context.allow = resolve; });
    } } },
  };
  // Replace the module URL because this test runs the browser script in an isolated context.
  runInNewContext(source.slice(source.indexOf('const opener')).replace('import.meta.url', "'https://example.org/'"), context);
  opener.click();
  return { buttons, calls, context, events };
}

test('opening controls starts no sensors and voice alone can scroll', () => {
  const { buttons, calls, context } = setup();
  assert.deepEqual(calls, []);
  buttons[0].click();
  const result = Object.assign([{ transcript: 'Scroll down.' }], { isFinal: true });
  context.listener.onresult({ results: [result], resultIndex: 0 });
  assert.deepEqual(calls, ['voice', [0, 300]]);
});

test('hiding the page stops voice and releases a late camera permission grant', async () => {
  const { buttons, calls, context, events } = setup();
  buttons[0].click();
  const pending = buttons[1].click();
  context.document.hidden = true;
  events.visibilitychange();
  context.allow({ getTracks: () => [{ stop: () => calls.push('released') }] });
  await pending;
  assert.deepEqual(calls, ['voice', 'camera', 'abort', 'released']);
});
