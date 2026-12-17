// Full view for Create and Play, including browsers without native fullscreen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bindFullView } from '../pillars/shared/full-view.js';

function setup() {
  const document = new EventTarget();
  const panel = new EventTarget();
  const button = new EventTarget();
  const classes = new Set();
  panel.classList = {
    contains: name => classes.has(name),
    add: name => classes.add(name),
    remove: name => classes.delete(name),
  };
  button.setAttribute = (name, value) => { button[name] = value; };
  panel.ownerDocument = document;
  const close = bindFullView(panel, button, text => text);
  return { panel, button, close, document };
}

test('Fallback full view works without fullscreen selectors and exits on Escape', () => {
  const { panel, button } = setup();
  button.dispatchEvent(new Event('click'));
  assert.equal(button['aria-pressed'], 'true');
  panel.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
  assert.equal(button['aria-pressed'], 'false');
  assert.equal(button.textContent, 'Fill the window');
});

test('Closing a tool cancels a delayed fallback and repeated clicks share a request', async () => {
  const { panel, button, close } = setup();
  const request = Promise.withResolvers();
  let calls = 0;
  panel.requestFullscreen = () => {
    calls++;
    return request.promise;
  };
  button.dispatchEvent(new Event('click'));
  button.dispatchEvent(new Event('click'));
  close();
  request.reject(new Error('Unavailable'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  assert.equal(panel.classList.contains('viewport-panel'), false);
});

test('Full view lets the toolbar wrap and the editor shrink on short screens', () => {
  const styles = readFileSync('pillars/create/media.css', 'utf8');
  assert.ok(styles.includes('#creative-embed:is(:fullscreen,.viewport-panel) iframe { height: 100%; min-height: 0; }'));
  assert.ok(styles.includes('#creative-embed:is(:fullscreen,.viewport-panel) .creative-embed-bar { flex: none; }'));
});
