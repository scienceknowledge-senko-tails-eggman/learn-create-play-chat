// Big .wasm files (up to about 50 MB) must keep streaming on slow connections.
import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { readFileSync } from 'node:fs';

const { GET } = await import('../api/releases.mjs');
const wasmRequest = () => new Request('https://site.test/api/releases?wasm=godot.editor.wasm.gz');

test('the wasm timeout stops once GitHub starts answering', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let signal;
  context.mock.method(globalThis, 'fetch', async (url, options) => {
    signal = options.signal;
    return new Response('wasm bytes', { status: 200 });
  });
  const response = await GET(wasmRequest());
  assert.equal(response.status, 200);
  context.mock.timers.tick(10 * 60 * 1000);  // ten minutes of slow downloading later
  assert.equal(signal.aborted, false);
  assert.equal(await response.text(), 'wasm bytes');
});

test('a GitHub that never answers gives a clear 502 instead of a crash', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  context.mock.method(globalThis, 'fetch', (url, options) => new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(new Error('aborted')));
  }));
  const pending = GET(wasmRequest());
  context.mock.timers.tick(15000);
  const response = await pending;
  assert.equal(response.status, 502);
});

test('the wasm handler never uses a timeout that covers the whole download', () => {
  const source = readFileSync('api/releases.mjs', 'utf8');
  const handler = source.slice(source.indexOf('async function handleWasmAsset'), source.indexOf('async function handleRequest'));
  // AbortSignal.timeout keeps counting while the body streams, so it would stop slow downloads halfway.
  assert.doesNotMatch(handler, /AbortSignal\.timeout|timeoutSignal\(/);
  assert.match(handler, /fetchWithStartTimeout\(/);
});

mock.restoreAll();
