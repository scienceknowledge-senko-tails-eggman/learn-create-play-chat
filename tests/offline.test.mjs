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
  globalThis.localStorage = {
    getItem: key => store.get(key),
    setItem: (key, value) => store.set(key, value),
  };
  globalThis.document = { documentElement: { hasAttribute: () => false } };
  const { offlineRequest } = await import('../prototype/offline-sync.js');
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
