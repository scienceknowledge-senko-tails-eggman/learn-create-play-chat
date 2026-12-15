import assert from 'node:assert/strict';
import test from 'node:test';

test('only same-origin activation requests can replace the offline worker', async () => {
  const origin = 'https://club.example';
  const handlers = new Map();
  let activations = 0;
  globalThis.packVersion = 'test';
  globalThis.packFiles = [];
  globalThis.self = {
    location: { origin },
    addEventListener: (type, handler) => handlers.set(type, handler),
    skipWaiting: async () => { activations++; },
  };
  await import('../deploy/vercel/offline-worker.js');
  const activate = (from, data = 'activate-offline-update') => {
    let result;
    handlers.get('message')({ origin: from, data, waitUntil(promise) { result = promise; } });
    return result;
  };
  await activate('https://other.example');
  await activate('');
  await activate(origin, 'other');
  assert.equal(activations, 0);
  await activate(origin);
  assert.equal(activations, 1);
});

test('offline sessions accept only server-format namespace digests', async () => {
  const store = new Map();
  globalThis.location = new URL('https://club.example/');
  globalThis.localStorage = {
    getItem: key => store.get(key),
    setItem: (key, value) => store.set(key, value),
  };
  globalThis.document = { documentElement: { hasAttribute: () => false } };
  const { offlineRequest } = await import('../pillars/shared/offline-sync.js');
  const valid = 'ab'.repeat(32);
  const session = scope => {
    globalThis.fetch = async () => Response.json({ scope });
    return offlineRequest('/api/session', {});
  };
  await session(valid);
  for (const bad of [null, [valid], valid + ':other', 'x'.repeat(64), '']) {
    await assert.rejects(session(bad), /Invalid offline session/);
  }
  assert.equal(store.get('lcpc:sync-scope'), valid);
});

test('direct and offline API calls stay on local routes', async () => {
  globalThis.location = new URL('https://club.example/');
  globalThis.document = { documentElement: { hasAttribute: () => false } };
  const { request } = await import('../pillars/shared/api.js');
  const { offlineRequest } = await import('../pillars/shared/offline-sync.js');
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(url.href);
    assert.equal(options.mode, 'same-origin');
    assert.equal(options.redirect, 'error');
    return Response.json({ ok: true });
  };
  for (const send of [request, offlineRequest]) {
    for (const path of ['https://other.example/', '//other.example/', '/api/../other', '/api/%2e%2e/other', '/other']) {
      await assert.rejects(send(path, {}), /Invalid API path/);
    }
    await send('/api/feedback?page=2', {});
  }
  assert.deepEqual(calls, Array(2).fill('https://club.example/api/feedback?page=2'));
});
